import "server-only";
import { z } from "zod";
import { resolveAdapter } from "../adapters/resolver";
import { withDatabase } from "../db/server";
import type { Job } from "./types";

// Operations alerts: a task that ended in "failed" leaves an error row in notifications_outbox (runner.ts). Each such
// row gets exactly one delivery task, keyed by the outbox id, so a repeated scan never sends the same alert twice.
// The delivery task is itself excluded: if the alert channel is down it cannot report its own failure.
export const opsAlertType = "ops.alert.deliver";
const keyPrefix = "ops-alert-telegram:";
const system = { kind: "system" } as const;

export async function queueFailureAlerts(now: Date): Promise<number> {
  return withDatabase(system, async (db) => {
    const result = await db.query(`
      insert into tasks (task_type, idempotency_key, run_after)
      select $2::text, $3::text || o.id::text, $1::timestamptz
      from notifications_outbox o join tasks t on t.id = o.task_id
      where o.severity = 'error' and t.task_type <> $2 and t.acceptance_run is null
        and o.created_at > $1::timestamptz - interval '7 days'
      order by o.created_at limit 20
      on conflict (idempotency_key) do nothing
      returning id
    `, [now, opsAlertType, keyPrefix]);
    return result.rowCount ?? 0;
  });
}

// The message names the task, its type, the attempts used and the notice kind. It never carries a payload or error text.
export async function deliverFailureAlert(job: Pick<Job, "idempotencyKey">): Promise<void> {
  const outboxId = job.idempotencyKey.startsWith(keyPrefix) ? z.uuid().safeParse(job.idempotencyKey.slice(keyPrefix.length)).data : undefined;
  if (!outboxId) throw new Error("Invalid alert identifier.");
  const row = await withDatabase(system, async (db) => {
    const { rows } = await db.query<{ task_id: string; task_type: string; attempts: number; kind: string }>(`
      select o.task_id, t.task_type, t.attempts, o.kind
      from notifications_outbox o join tasks t on t.id = o.task_id where o.id = $1
    `, [outboxId]);
    return rows[0];
  });
  if (!row) throw new Error("The alert source is gone.");
  const { mode, implementation } = await resolveAdapter("notify");
  if (mode !== "sandbox") throw new Error("The alert channel is unavailable.");
  const clean = (value: string) => value.toLowerCase().replace(/[^a-z0-9._-]/g, "_").slice(0, 48);
  await implementation.send({
    kind: "task_failed", severity: "error", taskId: row.task_id,
    summary: `type=${clean(row.task_type)} attempts=${Math.trunc(row.attempts)} kind=${clean(row.kind)}`,
  });
}
