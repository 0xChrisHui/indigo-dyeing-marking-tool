import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { transitionOrder } from "@/features/checkout/api/transition-order";
import { orderForPayment } from "@/features/checkout/orders";
import { available, currentSession } from "@/features/checkout/session";
import { system } from "@/features/checkout/store";
import { withDatabase } from "@/lib/db/server";
import { orderStatus } from "@/lib/contracts";
import { atomic, chains, currency, uuid, type AttemptRow } from "./model";

export { system, withDatabase };
export const minute = 60_000;
export const moduleId = "payments";
export const orderRecord = z.object({
  id: uuid, status: orderStatus, acceptance_run: z.string().nullable(), owner_key: z.string(), paid_at: z.date().nullable(),
});
export type OrderRecord = z.infer<typeof orderRecord>;

export async function buyerOrder(value: unknown, request?: Request) {
  const id = uuid.safeParse(value);
  return id.success && available() ? orderForPayment(id.data, await currentSession(request)) : null;
}

export async function lockOrder(db: PoolClient, id: string) {
  const { rows } = await db.query("select id, status, acceptance_run, owner_key, paid_at from orders where id = $1 for update", [id]);
  return rows[0] ? orderRecord.parse(rows[0]) : null;
}

export function expiredStripe(attempt: AttemptRow | null): attempt is AttemptRow & { method: "stripe"; status: "expired" } {
  return attempt?.method === "stripe" && attempt.status === "expired";
}

// Call under the order lock before reusing its payment row for a different attempt.
export async function archiveExpiredStripe(db: PoolClient, attempt: AttemptRow, now: Date) {
  const result = await db.query(`
    insert into stripe_attempt_history (reservation_id, order_id, provider_id, checkout_url, amount, currency,
      status, exception_code, created_at, archived_at)
    select reservation_id, order_id, provider_id, checkout_url, amount, currency, status, exception_code, created_at, $2
    from payments where reservation_id = $1 and method = 'stripe' and status = 'expired'
  `, [attempt.reservation_id, now]);
  if (result.rowCount !== 1) throw new Error("Expired payment could not be archived.");
}

export async function notice(db: PoolClient, orderId: string, kind: string, now: Date) {
  await db.query(`
    insert into notifications_outbox (kind, severity, order_id, summary, deduplication_key, created_at)
    values ($1,'warning',$2,'Payment needs review.',$3,$4) on conflict (deduplication_key) do nothing
  `, [kind, orderId, kind + ":" + orderId, now]);
}

export async function settle(db: PoolClient, attempt: {
  order_id: string; method: "stripe" | "crypto"; amount: number; currency: z.infer<typeof currency>;
}, providerEventId: string, now: Date) {
  const result = await transitionOrder({ payment: {
    orderId: attempt.order_id, method: attempt.method, amount: attempt.amount,
    currency: attempt.currency, providerEventId, signatureVerified: true, receivedAt: now.toISOString(),
  } }, db);
  const exception = result.ok ? null : result.reason;
  await db.query("update payments set status = $2, exception_code = $3 where order_id = $1",
    [attempt.order_id, exception ? "needs_review" : "succeeded", exception]);
  if (exception) await notice(db, attempt.order_id, exception, now);
  return result.ok;
}

export const fixtureSamples = z.enum([
  "exact", "short", "excess", "late", "wrong-contract", "wrong-asset", "wrong-chain", "wrong-recipient", "low-confirmations", "unmatched",
  "unproven-overpay",
]);
export const fixtureTransfer = z.object({
  quoteId: uuid.nullable(), chain: chains, asset: z.enum(["USDC", "BTC"]), contract: z.string().nullable(),
  address: z.string(), sender: z.string().nullable(), confirmations: z.int().nonnegative(),
  blockTime: z.int().positive(), amountAtomic: atomic,
});
export const fixtureData = z.object({
  clock: z.iso.datetime(),
  signingValue: z.uuid().optional(),
  stripeFault: z.enum(["paid-without-webhook", "unreachable", "expired"]).optional(),
  abortPayment: z.boolean().optional(),
  usdcUsdRate: z.number().positive().optional(),
  usdcUsdRateMicros: z.int().positive().optional(),
  txs: z.record(z.string(), fixtureSamples),
  transfers: z.record(z.string(), fixtureTransfer).optional(),
  refundHash: z.string().optional(),
});

export async function fixture(db: PoolClient, run: string | null, lock = false) {
  if (!run || process.env.TARGET_KIND !== "test") return null;
  const { rows } = await db.query("select fixture from payment_events where provider_event_id = $1 and kind = 'fixture'" +
    (lock ? " for update" : ""), ["fixture:" + run]);
  return rows[0] ? fixtureData.parse(rows[0].fixture) : null;
}
