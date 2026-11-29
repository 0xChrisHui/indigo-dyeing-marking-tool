import "server-only";
import { z } from "zod";
import type { PoolClient } from "pg";
import { resolveAdapter } from "@/lib/adapters/resolver";
import { regionKey, type RegionKey } from "@/lib/contracts";
import { withDatabase } from "@/lib/db/server";
import { enqueueJob } from "@/lib/jobs/runner";
import type { Job } from "@/lib/jobs/types";
import { listApprovedCopy } from "@/features/content-library/copy";
import { weekStart } from "@/features/content-library/model";
import { approvedSamples } from "@/features/content-library/samples";
import { fixtureCaption, fixtureSampleId, generationFault, generationType } from "./model";
import { lockRun, scopeClock, system, type DraftScope } from "./scope";

const tags = "#IndigoDyeing #TextileArt";
const namespace = "weekly";
const targets = regionKey.options.filter((region) => region !== "cn");
const jobKey = z.tuple([z.literal(generationType), z.string(), z.iso.date()]);

export function queueWeekly(now: Date) {
  return enqueueJob(generationType, [generationType, namespace, weekStart(now)].join(":"), now);
}

export function queueFromConsole(scope: DraftScope) {
  const now = scopeClock(scope.run);
  if (!scope.run) return queueWeekly(now);
  const { runId, owner } = scope.run;
  const key = [generationType, runId, weekStart(now)].join(":");
  return withDatabase(scope.actor, async (db) => {
    if (!await lockRun(db, runId, owner)) return undefined;
    await db.query(`
      insert into tasks (task_type, idempotency_key, run_after, acceptance_run)
      values ($1, $2, $3, $4) on conflict (idempotency_key) do nothing
    `, [generationType, key, now, runId]);
    const result = await db.query("select id from tasks where idempotency_key = $1 and task_type = $2", [key, generationType]);
    return z.object({ id: z.uuid() }).parse(result.rows[0]).id;
  });
}

async function captionFor(region: RegionKey) {
  const language = region === "latam" ? "es" : region === "me" ? "ar" : "en";
  const find = async (locale: typeof language) => (await listApprovedCopy(region, locale))
    .find((copy) => copy.type === "caption" && Boolean(copy.text.trim()) && (copy.locale === "en" || copy.backTranslationConfirmed));
  return await find(language) ?? (language === "en" ? undefined : await find("en"));
}

async function sources(runId: string | undefined) {
  if (runId) return [{ sampleId: fixtureSampleId, region: "global", captionId: null, caption: fixtureCaption }];
  const groups = await Promise.all(targets.map(async (region) => {
    const [samples, copy] = await Promise.all([approvedSamples(region, null), captionFor(region)]);
    return samples.filter(({ source }) => source !== "fixture" || region === "global")
      .toSorted((left, right) => (right.approvedAt ?? "").localeCompare(left.approvedAt ?? ""))
      .slice(0, 3)
      .map(({ sampleId }) => ({
        sampleId, region, captionId: copy?.snippetId ?? null,
        caption: (copy?.text.trim() || "Example · Caption pending approved selling points.") + "\n\n" + tags,
      }));
  }));
  return groups.flat();
}

async function activeAttempt(db: PoolClient, job: Job, runId: string | undefined) {
  if (!await lockRun(db, runId)) return false;
  const result = await db.query(`
    select 1 from tasks where id = $1 and status = 'running' and attempts = $2
      and acceptance_run is not distinct from $3::text for update
  `, [job.id, job.attempts, runId ?? null]);
  return result.rowCount === 1;
}

export async function generateDrafts(job: Job) {
  const [, scope, week] = jobKey.parse(job.idempotencyKey.split(":"));
  const runId = scope === namespace ? undefined : scope;
  const active = await withDatabase(system, async (db) => {
    if (!await activeAttempt(db, job, runId)) return false;
    if (runId) {
      const fault = await db.query("select 1 from audit_log where event_kind = $1 and subject_id = $2", [generationFault, runId]);
      if (fault.rowCount) throw new Error("Synthetic Instagram generation failure.");
    }
    return true;
  });
  if (!active) return;

  const adapter = await resolveAdapter("instagram");
  if (adapter.mode !== "mock") throw new Error("Draft generation requires the mock Instagram adapter.");
  const drafts = await sources(runId);
  for (const { sampleId } of drafts) await adapter.implementation.createDraft(sampleId);

  await withDatabase(system, async (db) => {
    if (!await activeAttempt(db, job, runId)) return;
    for (const draft of drafts) {
      await db.query(`
        insert into ig_drafts (sample_id, region_key, caption_snippet_id, caption, week_start, acceptance_run, position)
        select $1, $2, $3, $4, $5, $6, 1
        where exists (select 1 from sample_designs where sample_id = $1 and status = 'approved')
          and ($3::uuid is null or exists (select 1 from copy_snippets where snippet_id = $3 and status = 'approved'))
        on conflict do nothing
      `, [draft.sampleId, draft.region, draft.captionId, draft.caption, week, runId ?? null]);
    }
  });
}
