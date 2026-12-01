import "server-only";
import type { PoolClient } from "pg";
import { withDatabase } from "@/lib/db/server";
import { minute, reconcileType, system } from "./model";

const interval = 5 * minute;
export const sweepPrefix = reconcileType + ":sweep:";

export async function queueReconciliation(db: PoolClient, intentId: string, run: string | null, when: Date) {
  const key = [reconcileType, run, when.getTime(), intentId].filter((part) => part !== null).join(":");
  await db.query(`insert into tasks (task_type, idempotency_key, run_after, acceptance_run)
    values ($1,$2,$3,$4) on conflict (idempotency_key) do nothing`, [reconcileType, key, when, run]);
}

export async function ensureSweep(db: PoolClient, now: Date, currentJob?: string) {
  const next = new Date(now.getTime() + interval);
  await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [sweepPrefix]);
  // The shared runner changes run_after on backoff. Use the original schedule in the key to identify successors.
  await db.query(`
    insert into tasks (task_type, idempotency_key, run_after)
    select $1, $2, $3 where not exists (
      select 1 from tasks where task_type=$1 and acceptance_run is null
        and idempotency_key like $4 and status in ('pending','running')
        and ($5::uuid is null or (id <> $5 and substring(idempotency_key from ':([0-9]{1,15})$')::bigint > $6))
    ) on conflict (idempotency_key) do nothing
  `, [reconcileType, sweepPrefix + next.getTime(), next, sweepPrefix + "%", currentJob ?? null, now.getTime()]);
}

export async function scanReconciliation(now: Date, run: string | null, currentJob?: string) {
  // Commit the next timer before scanning so a scan failure still leaves a future run.
  if (run === null) await withDatabase(system, (db) => ensureSweep(db, now, currentJob));
  return withDatabase(system, async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [sweepPrefix + (run ?? "")]);
    const result = await db.query(`
      insert into tasks (task_type, idempotency_key, run_after, acceptance_run)
      select $1::text, concat_ws(':', $1::text, $2::text, $3::text, r.id), $4, $2
      from rice_intents r join orders o on o.id=r.order_id
      where o.acceptance_run is not distinct from $2 and r.provider_id is not null
        and (
          (r.refund_status is not null and not r.refund_signal_recorded) or
          (r.refund_status is null
            and (r.status='pending' or (r.status in ('expired','canceled') and not r.provider_terminal_confirmed))
            and (r.last_checked_at is null or r.last_checked_at <= $5))
        )
        and not exists (
          select 1 from tasks t where t.task_type=$1 and t.acceptance_run is not distinct from $2
            and t.idempotency_key like '%:' || r.id::text and t.status in ('pending','running')
        )
      order by r.last_checked_at nulls first, r.created_at, r.id limit 24
      on conflict (idempotency_key) do nothing
    `, [reconcileType, run, now.getTime(), now, new Date(now.getTime() - interval)]);
    return result.rowCount ?? 0;
  });
}
