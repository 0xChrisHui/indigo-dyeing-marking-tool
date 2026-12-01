import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { locale, regionKey } from "@/lib/contracts";
import { withDatabase } from "@/lib/db/server";
import type { RunIdentity } from "@/lib/acceptance/runs";
import { runJobs } from "@/lib/jobs/runner";
import { fixtureImage } from "@/features/content-library/model";
import { samplePrefix } from "@/features/content-library/scope";
import { mockEvents } from "./adapters/mock";
import { draftRow, draftStatus, fixedClock, fixtureCaption, fixtureSampleId, generationFault, generationType } from "./model";
import { fixtureModule, lockRun, system } from "./scope";

const seedStatus = draftStatus.exclude(["published"]);
const fixtureLanguage = locale.extract(["en", "es", "ar"]);
const regionalDraft = z.strictObject({ status: seedStatus, region: regionKey, language: fixtureLanguage });
export const fixtureInput = z.strictObject({
  drafts: seedStatus.array().max(10).optional(),
  regionalDrafts: regionalDraft.array().max(10).optional(),
}).refine(({ drafts, regionalDrafts }) => !drafts || !regionalDrafts);
export const fixtureControls = z.strictObject({
  clock: z.iso.datetime().optional(),
  fault: z.strictObject({ adapter: z.literal("instagram"), mode: z.literal("always-fail") }).optional(),
  runJobs: z.literal(generationType).optional(),
  withdraw: z.strictObject({ draftId: z.uuid(), source: z.enum(["image", "caption"]) }).optional(),
});

const fixtureCaptions = {
  en: "Hand-dyed indigo textile.",
  es: "Tejido teñido con índigo.",
  ar: "نسيج مصبوغ بالنيلة.",
};
const fixtureAdmin = (run: RunIdentity) => ({ kind: "admin" as const, id: run.owner });
async function seedSources(run: RunIdentity, drafts: z.infer<typeof regionalDraft>[]) {
  return withDatabase(fixtureAdmin(run), async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [run.runId]);
    if (!await lockRun(db, run.runId, run.owner)) return undefined;
    const sources = [];
    for (const [index, { region, language }] of drafts.entries()) {
      const topic = run.runId + "--ig-" + (index + 1);
      await db.query(`
        insert into sample_designs (sample_id, title, image_route, status, source, region_key, topic)
        values ($1, 'Indigo fixture', $2, 'draft', 'fixture', $3, $4)
        on conflict (topic, region_key, week_start) do nothing
      `, [samplePrefix(run) + randomUUID(), fixtureImage, region, topic]);
      const sample = await db.query("select sample_id as id from sample_designs where topic = $1 and region_key = $2", [topic, region]);
      const sampleId = z.object({ id: draftRow.shape.sampleId }).parse(sample.rows[0]).id;
      await db.query(`
        update sample_designs set status = 'approved', approved_by = $2, approved_at = $3
        where sample_id = $1 and status = 'draft'
      `, [sampleId, run.owner, fixedClock]);
      const caption = fixtureCaptions[language];
      const existing = await db.query(`
        select snippet_id as id from copy_snippets
        where acceptance_run = $1 and source = $2 and region_key = $3 and locale = $4
      `, [run.runId, topic, region, language]);
      const prior = z.object({ id: z.uuid() }).optional().parse(existing.rows[0]);
      if (prior) {
        sources.push({ sampleId, captionId: prior.id, caption });
        continue;
      }
      const copy = await db.query(`
        insert into copy_snippets (region_key, locale, text, source, snippet_type, back_translation, acceptance_run)
        values ($1, $2, $3, $4, 'caption', $5, $6) returning snippet_id as id
      `, [region, language, caption, topic, fixtureCaptions.en, run.runId]);
      const captionId = z.object({ id: z.uuid() }).parse(copy.rows[0]).id;
      await db.query("update copy_snippets set status = 'approved', back_translation_confirmed = true where snippet_id = $1", [captionId]);
      sources.push({ sampleId, captionId, caption });
    }
    return sources;
  });
}

export async function seedDrafts(run: RunIdentity, input: z.infer<typeof fixtureInput>) {
  const sources = input.regionalDrafts ? await seedSources(run, input.regionalDrafts) : [];
  if (!sources) return undefined;
  const drafts = input.regionalDrafts ?? (input.drafts ?? []).map((status) => ({ status, region: "global" }));
  return withDatabase(system, async (db) => {
    if (!await lockRun(db, run.runId, run.owner)) return undefined;
    const ids: Record<string, string> = {};
    for (const [index, { status, region }] of drafts.entries()) {
      const position = index + 1;
      const { sampleId, captionId, caption } = sources[index] ??
        { sampleId: fixtureSampleId, captionId: null, caption: fixtureCaption };
      await db.query(`
        insert into ig_drafts (sample_id, region_key, caption_snippet_id, caption, status, week_start, acceptance_run, position)
        values ($1, $2, $3, $4, $5, '2026-01-05', $6, $7) on conflict do nothing
      `, [sampleId, region, captionId, caption, status, run.runId, position]);
      const result = await db.query(`
        select draft_id as id from ig_drafts where acceptance_run = $1 and position = $2
          and sample_id = $3 and region_key = $4 and week_start = '2026-01-05'
      `, [run.runId, position, sampleId, region]);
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
    const calls = await db.query(`
      select count(*) filter (where event_kind = $1)::int as "mockCreateDraftCalls",
        count(*) filter (where event_kind = $2)::int as "mockPublishCalls"
      from audit_log where subject_id = $3 and event_kind in ($1, $2)
    `, [mockEvents.createDraft, mockEvents.publish, run.runId]);
    return {
      drafts: draftRow.pick({ id: true, status: true, caption: true }).array().parse(drafts.rows),
      registrations: z.object({ draftId: z.uuid() }).array().parse(registrations.rows),
      tasks: z.object({ id: z.uuid(), status: z.string(), attempts: z.number() }).array().parse(tasks.rows),
      outbox: z.object({ kind: z.string() }).array().parse(outbox.rows),
      ...z.object({ mockCreateDraftCalls: z.number(), mockPublishCalls: z.number() }).parse(calls.rows[0]),
    };
  });
}

export async function controlDrafts(run: RunIdentity, input: z.infer<typeof fixtureControls>, now: Date) {
  const withdrawal = input.withdraw;
  if (withdrawal) {
    const withdrawn = await withDatabase(fixtureAdmin(run), async (db) => {
      if (!await lockRun(db, run.runId, run.owner)) return false;
      const changed = withdrawal.source === "image"
        ? await db.query(`update sample_designs set status = 'withdrawn'
            where sample_id = (select sample_id from ig_drafts where draft_id = $1 and acceptance_run = $2)
              and starts_with(sample_id, $3)`,
        [withdrawal.draftId, run.runId, samplePrefix(run)])
        : await db.query(`update copy_snippets set status = 'withdrawn'
            where snippet_id = (select caption_snippet_id from ig_drafts where draft_id = $1 and acceptance_run = $2)
              and acceptance_run = $2`,
        [withdrawal.draftId, run.runId]);
      return changed.rowCount === 1;
    });
    if (!withdrawn) return false;
  }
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
    await db.query("delete from copy_snippets where acceptance_run = $1", [run.runId]);
    await db.query("delete from sample_designs where starts_with(sample_id, $1)", [samplePrefix(run)]);
    await db.query("delete from audit_log where event_kind = any($1) and subject_id = $2",
      [[generationFault, ...Object.values(mockEvents)], run.runId]);
    // Purge foundation-owned rows in the same transaction and run lock as the draft rows.
    await db.query("delete from notifications_outbox where task_id in (select id from tasks where acceptance_run = $1)", [run.runId]);
    await db.query("delete from tasks where acceptance_run = $1", [run.runId]);
    await db.query("delete from uploads where owner_key = $1 and starts_with(pathname, $2)", [run.owner, "acceptance/" + run.runId + "/"]);
    await db.query("delete from acceptance_runs where run_id = $1 and owner = $2 and module = $3", [run.runId, run.owner, fixtureModule]);
  });
}
