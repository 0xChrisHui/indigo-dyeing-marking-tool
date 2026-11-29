import "server-only";
import { createHmac } from "node:crypto";
import { withDatabase } from "./db/server";

export async function rateLimit(bucket: string, subject: string, maximum: number, now = new Date()): Promise<boolean> {
  const secret = process.env.JOBS_SHARED_SECRET;
  if (!secret) throw new Error("Configure service authorization before enabling write endpoints.");
  const hash = createHmac("sha256", secret).update(subject).digest("hex");
  const window = new Date(Math.floor(now.getTime() / 60_000) * 60_000);
  return withDatabase({ kind: "system" }, async (db) => {
    const result = await db.query(`
      insert into rate_limits (bucket, subject_hash, window_start, hits) values ($1, $2, $3, 1)
      on conflict (bucket, subject_hash, window_start) do update set hits = rate_limits.hits + 1
      where rate_limits.hits < $4 returning hits
    `, [bucket, hash, window, maximum]);
    return result.rowCount === 1;
  });
}

export type MeteredAdapter = "image-gen" | "llm" | "moderation" | "instagram";

export function reserveQuota(adapter: MeteredAdapter, cents: number, now = new Date()): Promise<boolean> {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error("Use a nonnegative integer cost in cents.");
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return withDatabase({ kind: "system" }, async (db) => {
    const result = await db.query(`
      with allowance as (
        select (value->>'calls')::integer as calls, (value->>'cents')::integer as cents
        from settings where setting_key = $1
      )
      insert into rate_limits (bucket, subject_hash, window_start, hits, reserved_cents)
      select $1, 'monthly', $2, 1, $3 from allowance where calls > 0 and cents >= $3
      on conflict (bucket, subject_hash, window_start) do update
        set hits = rate_limits.hits + 1, reserved_cents = rate_limits.reserved_cents + excluded.reserved_cents
      where rate_limits.hits < (select calls from allowance)
        and rate_limits.reserved_cents + excluded.reserved_cents <= (select cents from allowance)
      returning hits
    `, ["quota_" + adapter, month, cents]);
    if (result.rowCount === 1) return true;
    await db.query(`
      with recorded as (
        insert into tasks (task_type, idempotency_key, status, last_error)
        values ('foundation.quota', 'quota:' || $1, 'failed', 'quota_exhausted')
        on conflict (idempotency_key) do nothing returning id
      )
      insert into notifications_outbox (kind, severity, summary, deduplication_key, task_id)
      select 'quota_exhausted', 'warning', 'Monthly adapter quota exhausted.', $1, id from recorded
      on conflict (deduplication_key) do nothing
    `, [adapter + ":" + month.toISOString()]);
    return false;
  });
}
