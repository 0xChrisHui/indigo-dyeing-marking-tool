import "server-only";
import { withDatabase } from "../db/server";
import { loadHandlers } from "./registry";
import type { Job } from "./types";

const system = { kind: "system" } as const;
type Claimed = Job & { leaseToken: string };

export function enqueueJob(type: string, key: string, runAfter: Date) {
  return withDatabase(system, async (db) => {
    await db.query(
      "insert into tasks (task_type, idempotency_key, run_after) values ($1, $2, $3) on conflict (idempotency_key) do nothing",
      [type, key, runAfter],
    );
    const result = await db.query<{ id: string }>("select id from tasks where idempotency_key = $1 and task_type = $2", [key, type]);
    if (!result.rows[0]) throw new Error("Use a unique idempotency key for this job type.");
    return result.rows[0].id;
  });
}

function claimJobs(now: Date) {
  return withDatabase(system, async (db) => {
    await db.query(`
      with overdue as (
        select id from tasks where status = 'running' and lease_until <= $1 and attempts >= 3
        order by lease_until, id limit 4 for update skip locked
      ), exhausted as (
        update tasks set status = 'failed', last_error = 'lease_expired', lease_token = null, lease_until = null
        where id in (select id from overdue) returning id
      )
      insert into notifications_outbox (kind, severity, task_id, summary, deduplication_key)
      select 'job_failed', 'error', id, 'Task exhausted its retry budget.', 'failed:' || id::text from exhausted
      on conflict (deduplication_key) do nothing
    `, [now]);
    const result = await db.query<Claimed>(`
      with ready as (
        select id from tasks where run_after <= $1 and attempts < 3
          and (status = 'pending' or (status = 'running' and lease_until <= $1))
        order by run_after, id limit 4 for update skip locked
      )
      update tasks t set status = 'running', attempts = attempts + 1,
        lease_token = gen_random_uuid(), lease_until = $1::timestamptz + interval '2 minutes'
      from ready where ready.id = t.id
      returning t.id, task_type as type, idempotency_key as "idempotencyKey", attempts, lease_token as "leaseToken"
    `, [now]);
    return result.rows;
  });
}

async function finish(job: Claimed, errorCode: string | null, now: Date) {
  return withDatabase(system, async (db) => {
    await db.query(`
      with finished as (
        update tasks set status = $3, last_error = $4, run_after = $5, lease_token = null, lease_until = null
        where id = $1 and lease_token = $2 and status = 'running'
        returning id, status
      )
      insert into notifications_outbox (kind, severity, task_id, summary, deduplication_key)
      select 'job_failed', 'error', id, 'Task exhausted its retry budget.', 'failed:' || id::text
      from finished where status = 'failed' on conflict (deduplication_key) do nothing
    `, [job.id, job.leaseToken, errorCode ? (job.attempts >= 3 ? "failed" : "pending") : "succeeded",
      errorCode, new Date(now.getTime() + 60_000 * job.attempts)]);
  });
}

export async function runJobs(now: Date) {
  const handlers = await loadHandlers();
  const claimed = await claimJobs(now);
  await Promise.all(claimed.map(async (job) => {
    const handler = handlers.get(job.type);
    if (!handler) return finish(job, "handler_missing", now);
    try {
      await handler(job);
    } catch {
      return finish(job, "handler_failed", now);
    }
    return finish(job, null, now);
  }));
  return claimed.length;
}
