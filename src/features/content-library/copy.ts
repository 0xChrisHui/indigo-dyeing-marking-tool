import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { copySnippet, type Locale, type RegionKey } from "@/lib/contracts";
import type { RunIdentity } from "@/lib/acceptance/runs";
import { withDatabase } from "@/lib/db/server";
import { copyInput, needsBackTranslation, normalize, reviewCopy, termInput } from "./model";
import { lockRun, type LibraryScope } from "./scope";

const copyColumns = `snippet_id as "snippetId", region_key as "regionKey", locale, text, snippet_type as type,
  source, status, back_translation as "backTranslation", back_translation_confirmed as "backTranslationConfirmed"`;
const copyRow = copySnippet.extend({ source: z.string(), backTranslation: z.string().nullable() });
const termRow = z.object({ id: z.uuid(), term: z.string(), region: copySnippet.shape.regionKey.nullable(), active: z.boolean() });
const inRun = "acceptance_run is not distinct from $1::text";
const readScope = "(acceptance_run is null or acceptance_run = $1)";
const actor = (scope: LibraryScope) => ({ kind: "admin" as const, id: scope.admin.id });

export function listApprovedCopy(region: RegionKey, language: Locale, run?: RunIdentity) {
  return withDatabase({ kind: run ? "system" : "guest" }, async (db) => {
    const result = await db.query(`select ${copyColumns} from copy_snippets
      where ${readScope} and region_key = $2 and locale in ($3, 'en') and status = 'approved'
      order by created_at, snippet_id`, [run?.runId ?? null, region, language]);
    const copy = copySnippet.array().parse(result.rows);
    const localized = copy.filter((entry) => entry.locale === language);
    return localized.length ? localized : copy;
  });
}

export function libraryCopy(scope: LibraryScope) {
  return withDatabase(actor(scope), async (db) => {
    const params = [scope.run?.runId ?? null];
    const copy = await db.query(`select ${copyColumns} from copy_snippets where ${inRun} order by created_at, snippet_id`, params);
    const terms = await db.query(`select term_id as id, term, region_key as region, active from banned_terms where ${inRun} order by term`, params);
    return { copy: copyRow.array().parse(copy.rows), terms: termRow.array().parse(terms.rows) };
  });
}

export function createCopy(scope: LibraryScope, input: z.infer<typeof copyInput>) {
  return withDatabase(actor(scope), async (db) => {
    if (!await lockRun(db, scope.run)) return null;
    const result = await db.query(`
      insert into copy_snippets (region_key, locale, text, snippet_type, source, back_translation, acceptance_run)
      values ($1, $2, $3, $4, $5, $6, $7) returning snippet_id as id
    `, [input.region, input.locale, input.text, input.type, input.source, input.backTranslation ?? null, scope.run?.runId ?? null]);
    return z.object({ id: z.uuid() }).parse(result.rows[0]);
  });
}

export function changeCopy(scope: LibraryScope, id: string, change: z.infer<typeof reviewCopy>) {
  return withDatabase(actor(scope), async (db) => {
    if (!await lockRun(db, scope.run)) return "not_found";
    const run = scope.run?.runId ?? null;
    const result = await db.query(`select ${copyColumns} from copy_snippets where ${inRun} and snippet_id = $2 for update`, [run, id]);
    const entry = copyRow.optional().parse(result.rows[0]);
    if (!entry) return "not_found";

    if (change === "confirm") {
      if (entry.status !== "draft" || !needsBackTranslation(entry.locale) || !entry.backTranslation) return "back_translation_required";
      await db.query("update copy_snippets set back_translation_confirmed = true where snippet_id = $1", [id]);
    } else if (change === "publish") {
      if (entry.status !== "draft") return "invalid_transition";
      if (needsBackTranslation(entry.locale) && !entry.backTranslationConfirmed) return "back_translation_required";
      if (entry.type !== "sellingPoint") {
        const points = await db.query(`
          select 1 from copy_snippets where ${readScope} and region_key = $2 and status = 'approved' and snippet_type = 'sellingPoint' limit 1
        `, [run, entry.regionKey]);
        if (points.rowCount !== 1) return "selling_points_required";
      }
      await db.query("update copy_snippets set status = 'approved' where snippet_id = $1", [id]);
    } else {
      if (entry.status !== "approved") return "invalid_transition";
      await db.query("update copy_snippets set status = 'withdrawn' where snippet_id = $1", [id]);
    }
    await audit(db, "copy_" + change, scope.admin.id, id);
    return "ok";
  });
}

export async function activeTerms(db: PoolClient, scope: LibraryScope, region: RegionKey) {
  const result = await db.query(`select term from banned_terms where ${readScope} and active and (region_key is null or region_key = $2)`,
    [scope.run?.runId ?? null, region]);
  return z.object({ term: z.string() }).array().parse(result.rows).map(({ term }) => term);
}

export function addTerm(scope: LibraryScope, input: z.infer<typeof termInput>) {
  const term = normalize(input.term);
  if (!term || term.length > 100) return null;
  return withDatabase(actor(scope), async (db) => {
    if (!await lockRun(db, scope.run)) return null;
    const result = await db.query(`
      insert into banned_terms (term, region_key, acceptance_run) values ($1, $2, $3)
      on conflict (term, coalesce(region_key, ''), coalesce(acceptance_run, ''))
      do update set active = true returning term_id as id
    `, [term, input.region, scope.run?.runId ?? null]);
    const inserted = z.object({ id: z.uuid() }).parse(result.rows[0]);
    await audit(db, "banned_term_enabled", scope.admin.id, inserted.id);
    return inserted;
  });
}

export function disableTerm(scope: LibraryScope, id: string) {
  return withDatabase(actor(scope), async (db) => {
    if (!await lockRun(db, scope.run)) return false;
    const result = await db.query(`update banned_terms set active = false where ${inRun} and term_id = $2 and active`,
      [scope.run?.runId ?? null, id]);
    if (result.rowCount === 1) await audit(db, "banned_term_disabled", scope.admin.id, id);
    return result.rowCount === 1;
  });
}

async function audit(db: PoolClient, event: string, actorId: string, subject: string) {
  await db.query("insert into audit_log (event_kind, actor_id, subject_id) values ($1, $2, $3)", [event, actorId, subject]);
}
