import "server-only";
import { withDatabase } from "../db/server";
import { defaultFailureNotice, loadRegistry } from "./registry";
import type { Job, JobScope } from "./types";

const system = { kind: "system" } as const;
type Claimed = Job & { leaseToken: string };

export function enqueueJob(type: string, key: string, runAfter: Date, options: { acceptanceRun?: string } = {}) {
  // Idempotency keys are unique across all tasks, so a key reused by a second acceptance run would hand back the
  // first run's task, which the second run's scoped worker cannot claim. Require the run id inside the key.
  if (options.acceptanceRun) {
    const others = (key.match(/e2e-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/g) ?? []).filter((id) => id !== options.acceptanceRun);
    if (!key.includes(options.acceptanceRun) || others.length > 0) {
      return Promise.reject(new Error("Include only this acceptance run's id in the idempotency key of its jobs."));
    }
  }
  return withDatabase(system, async (db) => {
    await db.query(
      "insert into tasks (task_type, idempotency_key, run_after, acceptance_run) values ($1, $2, $3, $4) on conflict (idempotency_key) do nothing",
      [type, key, runAfter, options.acceptanceRun ?? null],
    );
    const result = await db.query<{ id: string }>("select id from tasks where idempotency_key = $1 and task_type = $2", [key, type]);
    if (!result.rows[0]) throw new Error("Use a unique idempotency key for this job type.");
    return result.rows[0].id;
  });
}

// Only the listed types and only the tasks queued for that acceptance run. Without a run,
// tasks queued for an acceptance run are left alone.
const scopeFilter = `
  and ($2::text[] is null or task_type = any($2))
  and (($3::text is null and acceptance_run is null) or acceptance_run = $3)`;

function claimJobs(now: Date, notices: ReadonlyMap<string, string>, scope: JobScope) {
  const types = scope.types ? [...scope.types] : null;
  const run = scope.acceptanceRun ?? null;
  return withDatabase(system, async (db) => {
    await db.query(`
      with overdue as (
        select id from tasks where status = 'running' and lease_until <= $1 and attempts >= 3 ${scopeFilter}
        order by lease_until, id limit 4 for update skip locked
      ), exhausted as (
        update tasks set status = 'failed', last_error = 'lease_expired', lease_token = null, lease_until = null
        where id in (select id from overdue) returning id, task_type
      )
      insert into notifications_outbox (kind, severity, task_id, summary, deduplication_key)
      select coalesce($4::jsonb ->> task_type, '${defaultFailureNotice}'), 'error', id, 'Task exhausted its retry budget.', 'failed:' || id::text
      from exhausted
      on conflict (deduplication_key) do nothing
    `, [now, types, run, JSON.stringify(Object.fromEntries(notices))]);
    const result = await db.query<Claimed>(`
      with ready as (
        select id from tasks where run_after <= $1 and attempts < 3
          and (status = 'pending' or (status = 'running' and lease_until <= $1)) ${scopeFilter}
        order by run_after, id limit 4 for update skip locked
      )
      update tasks t set status = 'running', attempts = attempts + 1,
        lease_token = gen_random_uuid(), lease_until = $1::timestamptz + interval '2 minutes'
      from ready where ready.id = t.id
      returning t.id, task_type as type, idempotency_key as "idempotencyKey", attempts, lease_token as "leaseToken"
    `, [now, types, run]);
    return result.rows;
  });
}

async function finish(job: Claimed, errorCode: string | null, now: Date, failureKind: string) {
  return withDatabase(system, async (db) => {
    await db.query(`
      with finished as (
        update tasks set status = $3, last_error = $4, run_after = $5, lease_token = null, lease_until = null
        where id = $1 and lease_token = $2 and status = 'running'
        returning id, status
      )
      insert into notifications_outbox (kind, severity, task_id, summary, deduplication_key)
      select $6, 'error', id, 'Task exhausted its retry budget.', 'failed:' || id::text
      from finished where status = 'failed' on conflict (deduplication_key) do nothing
    `, [job.id, job.leaseToken, errorCode ? (job.attempts >= 3 ? "failed" : "pending") : "succeeded",
      errorCode, new Date(now.getTime() + 60_000 * job.attempts), failureKind]);
  });
}

export async function runJobs(now: Date, scope: JobScope = {}) {
  const { handlers, failureNotices } = await loadRegistry();
  const claimed = await claimJobs(now, failureNotices, scope);
  await Promise.all(claimed.map(async (job) => {
    const kind = failureNotices.get(job.type) ?? defaultFailureNotice;
    const handler = handlers.get(job.type);
    if (!handler) return finish(job, "handler_missing", now, kind);
    try {
      await handler(job);
    } catch {
      return finish(job, "handler_failed", now, kind);
    }
    return finish(job, null, now, kind);
  }));
  return claimed.length;
}
