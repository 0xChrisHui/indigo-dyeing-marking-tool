import "server-only";
import { z } from "zod";
import { withDatabase } from "@/lib/db/server";
import type { RunIdentity } from "@/lib/acceptance/runs";
import { runJobs } from "@/lib/jobs/runner";
import { draftRow, draftStatus, fixtureCaption, fixtureSampleId, generationFault, generationType } from "./model";
import { fixtureModule, lockRun, system } from "./scope";

export const fixtureInput = z.strictObject({ drafts: draftStatus.exclude(["published"]).array().max(10).optional() });
export const fixtureControls = z.strictObject({
  clock: z.iso.datetime().optional(),
  fault: z.strictObject({ adapter: z.literal("instagram"), mode: z.literal("always-fail") }).optional(),
  runJobs: z.literal(generationType).optional(),
});

export function seedDrafts(run: RunIdentity, input: z.infer<typeof fixtureInput>) {
  return withDatabase(system, async (db) => {
    if (!await lockRun(db, run.runId, run.owner)) return undefined;
    const ids: Record<string, string> = {};
    for (const [index, status] of (input.drafts ?? []).entries()) {
      const position = index + 1;
      await db.query(`
        insert into ig_drafts (sample_id, region_key, caption, status, week_start, acceptance_run, position)
        values ($1, 'global', $2, $3, '2026-01-05', $4, $5) on conflict do nothing
      `, [fixtureSampleId, fixtureCaption, status, run.runId, position]);
      const result = await db.query(`
        select draft_id as id from ig_drafts where acceptance_run = $1 and position = $2
      `, [run.runId, position]);
      ids["draft" + position] = z.object({ id: z.uuid() }).parse(result.rows[0]).id;
    }
    const resource = await db.query("select current_schema() as database");
    const database = z.object({ database: z.string() }).parse(resource.rows[0]).database;
    return { ids, resources: { database, blob: "mock-instagram" } };
  });
}

export function draftSnapshot(run: RunIdentity) {
  return withDatabase(system, async (db) => {
    if (!await lockRun(db, run.runId, run.owner)) return undefined;
    const drafts = await db.query(`
      select draft_id as id, status, caption from ig_drafts where acceptance_run = $1 order by week_start, position, draft_id
    `, [run.runId]);
    const registrations = await db.query(`
      select draft_id as "draftId" from ig_publish_log where acceptance_run = $1 order by registered_at
    `, [run.runId]);
    const tasks = await db.query(`
      select id, status, attempts from tasks where acceptance_run = $1 and task_type = $2 order by created_at, id
    `, [run.runId, generationType]);
    const outbox = await db.query(`
      select kind from notifications_outbox where task_id in
        (select id from tasks where acceptance_run = $1 and task_type = $2) order by created_at, id
    `, [run.runId, generationType]);
    return {
      drafts: draftRow.pick({ id: true, status: true, caption: true }).array().parse(drafts.rows),
      registrations: z.object({ draftId: z.uuid() }).array().parse(registrations.rows),
      tasks: z.object({ id: z.uuid(), status: z.string(), attempts: z.number() }).array().parse(tasks.rows),
      outbox: z.object({ kind: z.string() }).array().parse(outbox.rows),
      mockPublishCalls: 0, // The adapter only creates drafts and has no publish operation.
    };
  });
}

export async function controlDrafts(run: RunIdentity, input: z.infer<typeof fixtureControls>, now: Date) {
  if (input.fault) {
    const written = await withDatabase(system, async (db) => {
      if (!await lockRun(db, run.runId, run.owner)) return false;
      await db.query(`
        insert into audit_log (event_kind, actor_id, subject_id)
        select $1, $2, $3 where not exists (select 1 from audit_log where event_kind = $1 and subject_id = $3)
      `, [generationFault, run.owner, run.runId]);
      return true;
    });
    if (!written) return false;
  }
  if (input.runJobs) await runJobs(now, { types: [input.runJobs], acceptanceRun: run.runId });
  return true;
}

export function cleanupDrafts(run: RunIdentity, expiresAt: Date, expiredOnly: boolean) {
  return withDatabase(system, async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [run.runId]);
    const registered = await db.query(`
      select 1 from acceptance_runs where run_id = $1 and owner = $2 and module = $3
        and expires_at = $4 and (not $5 or expires_at <= now())
    `, [run.runId, run.owner, fixtureModule, expiresAt, expiredOnly]);
    if (registered.rowCount !== 1) return;
    await db.query("delete from ig_publish_log where acceptance_run = $1", [run.runId]);
    await db.query("delete from ig_drafts where acceptance_run = $1", [run.runId]);
    await db.query("delete from audit_log where event_kind = $1 and subject_id = $2", [generationFault, run.runId]);
    // Purge foundation-owned rows in the same transaction and run lock as the draft rows.
    await db.query("delete from notifications_outbox where task_id in (select id from tasks where acceptance_run = $1)", [run.runId]);
    await db.query("delete from tasks where acceptance_run = $1", [run.runId]);
    await db.query("delete from uploads where owner_key = $1 and starts_with(pathname, $2)", [run.owner, "acceptance/" + run.runId + "/"]);
    await db.query("delete from acceptance_runs where run_id = $1 and owner = $2 and module = $3", [run.runId, run.owner, fixtureModule]);
  });
}
