import "server-only";
import type { PoolClient } from "pg";
import { withDatabase } from "@/lib/db/server";
import { canExport, draftRow } from "./model";
import { lockRun, scopeClock, type DraftScope } from "./scope";

const approvedCaption = "c.status = 'approved' and (c.locale not in ('es', 'ar') or c.back_translation_confirmed)";
const fixtureCaption = "d.acceptance_run is not null and d.caption_snippet_id is null";
const columns = `d.draft_id as id, d.status, d.caption, d.sample_id as "sampleId",
  d.region_key as region, d.week_start::text as week,
  coalesce(c.locale, 'en') as "captionLanguage",
  coalesce(s.status = 'approved', false) as "imageAvailable",
  (coalesce(s.status = 'approved', false) and
    ((${fixtureCaption}) or coalesce(${approvedCaption}, false))) as ready`;
const captionSource = "c.snippet_id = d.caption_snippet_id and c.acceptance_run is not distinct from d.acceptance_run";
const sources = `left join sample_designs s on s.sample_id = d.sample_id
  left join copy_snippets c on ${captionSource}`;
const inScope = "d.acceptance_run is not distinct from $1::text";

export function listDrafts(scope: DraftScope) {
  return withDatabase(scope.actor, async (db) => {
    if (!await lockRun(db, scope.run?.runId, scope.run?.owner)) return [];
    const result = await db.query(`
      select ${columns} from ig_drafts d ${sources}
      where ${inScope} order by d.week_start desc, d.position, d.draft_id
    `, [scope.run?.runId ?? null]);
    return draftRow.array().parse(result.rows);
  });
}

async function selectDraft(db: PoolClient, scope: DraftScope, id: string, lock = false) {
  if (!await lockRun(db, scope.run?.runId, scope.run?.owner)) return undefined;
  const params = [scope.run?.runId ?? null, id];
  if (lock) {
    // Read source approval after acquiring the draft lock, including when another export held it.
    const locked = await db.query(`select 1 from ig_drafts d where ${inScope} and d.draft_id = $2 for update`, params);
    if (locked.rowCount !== 1) return undefined;
  }
  const result = await db.query(`
    select ${columns} from ig_drafts d ${sources} where ${inScope} and d.draft_id = $2
  `, params);
  return draftRow.optional().parse(result.rows[0]);
}

export function findDraft(scope: DraftScope, id: string) {
  return withDatabase(scope.actor, (db) => selectDraft(db, scope, id));
}

async function lockApprovedSources(db: PoolClient, id: string) {
  // Hold the approved sources through the transition so a concurrent withdrawal must wait.
  const locked = await db.query(`
    select 1 from ig_drafts d join sample_designs s on s.sample_id = d.sample_id
    where d.draft_id = $1 and s.status = 'approved'
      and ((${fixtureCaption}) or exists (
        select 1 from copy_snippets c where ${captionSource} and ${approvedCaption} for share of c
      ))
    for share of s
  `, [id]);
  return locked.rowCount === 1;
}

type Action = "approve" | "export" | "register";
const transition = {
  approve: { from: "pending", to: "approved" },
  export: { from: "approved", to: "exported" },
  register: { from: "exported", to: "published" },
} as const;

export function advanceDraft(scope: DraftScope, id: string, action: Action) {
  return withDatabase(scope.actor, async (db) => {
    const draft = await selectDraft(db, scope, id, true);
    if (!draft) return "not_found";
    if (action === "register" && draft.status === "published") return "already_registered";
    const { from, to } = transition[action];
    if (action === "export" ? !canExport(draft.status) : draft.status !== from) return "invalid_transition";
    if (action !== "register" && (!draft.ready || !await lockApprovedSources(db, draft.id))) return "content_unavailable";

    if (action === "register") {
      const now = scopeClock(scope.run);
      const inserted = await db.query(`
        insert into ig_publish_log (draft_id, acceptance_run, registered_at, registered_by, registered_day)
        values ($1, $2, $3, $4, ($3::timestamptz at time zone 'UTC')::date)
        on conflict do nothing
      `, [draft.id, scope.run?.runId ?? null, now, scope.actor.id]);
      if (inserted.rowCount !== 1) return "daily_limit";
    }

    if (draft.status !== to) await db.query("update ig_drafts set status = $2 where draft_id = $1", [id, to]);
    return "ok";
  });
}
