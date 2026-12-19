import "server-only";
import { z } from "zod";
import { withDatabase } from "@/lib/db/server";
import { fixtureModule, lockRun, samplePrefix, system } from "./scope";
import type { RunIdentity } from "@/lib/acceptance/runs";
import { runJobs } from "@/lib/jobs/runner";
import { generationFault, generationType } from "./generation";
import { imageRoute } from "./model";

export const fixtureInput = z.strictObject({
  bannedTerm: z.literal("fixture-forbidden").optional(),
  copy: z.tuple([z.literal("es"), z.literal("ar")]).optional(),
});
export const fixtureControls = z.strictObject({
  clock: z.iso.datetime().optional(),
  fault: z.strictObject({ adapter: z.literal("image-gen"), mode: z.literal("always-fail") }).optional(),
  runJobs: z.literal(generationType).optional(),
});

export function seedLibrary(run: RunIdentity, input: z.infer<typeof fixtureInput>) {
  return withDatabase(system, async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [run.runId]);
    if (input.bannedTerm) {
      await db.query("insert into banned_terms (term, acceptance_run) values ($1, $2) on conflict do nothing", [input.bannedTerm, run.runId]);
    }
    for (const language of input.copy ?? []) {
      await db.query(`
        insert into copy_snippets (region_key, locale, text, source, snippet_type, acceptance_run)
        select $1, $2, $3, 'Example', 'caption', $4
        where not exists (select 1 from copy_snippets where acceptance_run = $4 and locale = $2 and text = $3 and source = 'Example')
      `, [language === "es" ? "latam" : "me", language, "Example · Synthetic copy " + language, run.runId]);
    }
    const copy = await db.query(`
      select locale, snippet_id from copy_snippets where acceptance_run = $1 and source = 'Example'
        and (locale, text) in (('es', 'Example · Synthetic copy es'), ('ar', 'Example · Synthetic copy ar'))
    `, [run.runId]);
    const ids = Object.fromEntries(z.array(z.object({
      locale: z.enum(["ar", "es"]), snippet_id: z.uuid(),
    })).parse(copy.rows).map(({ locale, snippet_id }) => [locale, snippet_id]));
    const resource = await db.query("select current_schema() as database");
    const database = z.object({ database: z.string() }).parse(resource.rows[0]).database;
    return { ids, resources: { database, blob: "mock-content-library" } };
  });
}

export function librarySnapshot(run: RunIdentity) {
  return withDatabase(system, async (db) => {
    if (!await lockRun(db, run)) return null;
    const prefix = samplePrefix(run);
    const samples = await db.query(`
      select sample_id as id, title, status from sample_designs where starts_with(sample_id, $1) order by created_at, sample_id
    `, [prefix]);
    const copy = await db.query(`
      select locale, status, back_translation_confirmed as "backTranslationConfirmed" from copy_snippets
      where acceptance_run = $1 order by created_at, snippet_id
    `, [run.runId]);
    const tasks = await db.query(`
      select status, attempts from tasks where acceptance_run = $1 and task_type = $2 order by created_at, id
    `, [run.runId, generationType]);
    const audit = await db.query(`
      select event_kind as kind, subject_id as "subjectId" from audit_log where starts_with(subject_id, $1) order by created_at, id
    `, [prefix]);
    const outbox = await db.query(`
      select kind from notifications_outbox where task_id in
        (select id from tasks where acceptance_run = $1 and task_type = $2) order by created_at, id
    `, [run.runId, generationType]);
    return {
      samples: z.object({ id: z.string(), title: z.string(), status: z.string() }).array().parse(samples.rows)
        .map((sample) => ({ ...sample, imageRoute: imageRoute(sample.id) })),
      copy: z.object({ locale: z.string(), status: z.string(), backTranslationConfirmed: z.boolean() }).array().parse(copy.rows),
      tasks: z.object({ status: z.string(), attempts: z.number() }).array().parse(tasks.rows),
      audit: z.object({ kind: z.string(), subjectId: z.string() }).array().parse(audit.rows),
      outbox: z.object({ kind: z.string() }).array().parse(outbox.rows),
    };
  });
}

export async function controlLibrary(run: RunIdentity, input: z.infer<typeof fixtureControls>, now: Date) {
  if (input.fault) {
    const updated = await withDatabase(system, async (db) => {
      if (!await lockRun(db, run)) return false;
      await db.query(`
        insert into audit_log (event_kind, actor_id, subject_id)
        select $1, $2, $3 where not exists (select 1 from audit_log where event_kind = $1 and subject_id = $3)
      `, [generationFault, run.owner, run.runId]);
      return true;
    });
    if (!updated) return false;
  }
  if (input.runJobs) await runJobs(now, { types: [input.runJobs], acceptanceRun: run.runId });
  return true;
}

export function cleanupLibrary(run: RunIdentity, expiresAt: Date, expiredOnly: boolean) {
  return withDatabase(system, async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [run.runId]);
    const registered = await db.query(`
      select 1 from acceptance_runs where run_id = $1 and owner = $2 and module = $3
        and expires_at = $4 and (not $5 or expires_at <= now())
    `, [run.runId, run.owner, fixtureModule, expiresAt, expiredOnly]);
    if (registered.rowCount !== 1) return;
    await db.query("delete from audit_log where starts_with(subject_id, $1) or (event_kind = $2 and subject_id = $3)",
      [samplePrefix(run), generationFault, run.runId]);
    await db.query(`
      with owned_copy as (select snippet_id::text as id from copy_snippets where acceptance_run = $1),
      owned_terms as (select term_id::text as id from banned_terms where acceptance_run = $1)
      delete from audit_log where subject_id in (select id from owned_copy union all select id from owned_terms)
    `, [run.runId]);
    await db.query("delete from sample_designs where starts_with(sample_id, $1)", [samplePrefix(run)]);
    await db.query("delete from copy_snippets where acceptance_run = $1", [run.runId]);
    await db.query("delete from banned_terms where acceptance_run = $1", [run.runId]);
    // Keep fixture cleanup and the foundation-owned rows in the same run lock and transaction.
    await db.query("delete from notifications_outbox where task_id in (select id from tasks where acceptance_run = $1)", [run.runId]);
    await db.query("delete from tasks where acceptance_run = $1", [run.runId]);
    await db.query("delete from uploads where owner_key = $1 and starts_with(pathname, $2)", [run.owner, "acceptance/" + run.runId + "/"]);
    await db.query("delete from acceptance_runs where run_id = $1 and owner = $2 and module = $3", [run.runId, run.owner, fixtureModule]);
  });
}
