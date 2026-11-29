import "server-only";
import { z } from "zod";
import { regionKey } from "@/lib/contracts";
import { withDatabase } from "@/lib/db/server";
import { resolveAdapter } from "@/lib/adapters/resolver";
import type { Job } from "@/lib/jobs/types";
import { activeTerms } from "./copy";
import { fixtureImage, generationInput, isBanned, weekStart } from "./model";
import { topicKey } from "./samples";
import { lockRun, scopeClock, system, type LibraryScope } from "./scope";

export const generationType = "library.generate";
export const generationFault = "library_fixture_image_gen_failure";
const baselineTerms = ["politics", "religion", "hate speech", "pornography", "brand logo",
  "政治", "宗教", "仇恨言论", "色情", "品牌标志", "política", "pornografía", "سياسة", "إباحية"];

export async function queueSample(scope: LibraryScope, input: z.infer<typeof generationInput>) {
  const now = scopeClock(scope.run);
  const week = weekStart(now);
  const runId = scope.run?.runId;
  const topic = topicKey(input.topic, runId);
  const key = [generationType, runId ?? "library", input.region, week, topic].join(":");
  return withDatabase({ kind: "admin", id: scope.admin.id }, async (db) => {
    if (!await lockRun(db, scope.run)) return { code: "not_found" } as const;
    if (isBanned(input.prompt, [...baselineTerms, ...await activeTerms(db, scope, input.region)])) {
      return { code: "banned_prompt" } as const;
    }
    const existing = await db.query("select 1 from sample_designs where topic = $1 and region_key = $2 and week_start = $3",
      [topic, input.region, week]);
    if (existing.rowCount) return { code: "duplicate_topic" } as const;

    // Keep the task and its idempotency key free of the original prompt. The configured Mock always returns the same example.
    await db.query(`
      insert into tasks (task_type, idempotency_key, run_after, acceptance_run)
      values ($1, $2, $3, $4) on conflict (idempotency_key) do nothing
    `, [generationType, key, now, runId ?? null]);
    const result = await db.query("select id from tasks where task_type = $1 and idempotency_key = $2", [generationType, key]);
    return z.object({ id: z.uuid() }).parse(result.rows[0]);
  });
}

const jobKey = z.tuple([
  z.literal(generationType), z.string().regex(/^(?:library|e2e-[0-9a-f-]{36})$/),
  regionKey, z.iso.date(), z.string().regex(/^[0-9a-f]{64}$/),
]);

export async function generateSample(job: Job) {
  const [, namespace, region, week, topic] = jobKey.parse(job.idempotencyKey.split(":"));
  const runId = namespace === "library" ? null : namespace;
  const id = (runId ? runId + "--" : "") + job.id;
  if (runId) {
    const failure = await withDatabase(system, (db) => db.query(`
      select 1 from audit_log where event_kind = $1 and subject_id = $2
    `, [generationFault, runId]));
    if (failure.rowCount) throw new Error("Synthetic image generator failure.");
  }
  const adapter = await resolveAdapter("image-gen");
  if (adapter.mode !== "mock") throw new Error("Sample generation requires the configured example provider.");
  const generated = await adapter.implementation.generate({
    prompt: "Example indigo textile pattern", seed: Number.parseInt(topic.slice(0, 8), 16),
  });
  if (generated.imageRoute !== fixtureImage) throw new Error("The example image is unavailable.");

  await withDatabase(system, async (db) => {
    if (runId) await db.query("select pg_advisory_xact_lock_shared(hashtextextended($1, 0))", [runId]);
    const task = await db.query(`
      select 1 from tasks where id = $1 and status = 'running' and attempts = $2
        and acceptance_run is not distinct from $3::text for update
    `, [job.id, job.attempts, runId]);
    if (task.rowCount !== 1) return;
    await db.query(`
      insert into sample_designs (sample_id, title, image_route, status, source, region_key, topic, week_start, created_at)
      values ($1, $2, $3, 'draft', 'generated', $4, $5, $6, coalesce($7::timestamptz, now()))
      on conflict (topic, region_key, week_start) do nothing
    `, [id, "Example · Generated indigo pattern", fixtureImage, region, topic, week, runId ? week : null]);
  });
}
