import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { available, fixtureActors, grantOrderAccess } from "@/features/checkout/session";
import { listOrderSignals, transitionOrder } from "@/features/checkout";
import { fixturePreview, insertOrder } from "@/features/checkout/orders";
import { signPayload, verifyPayload } from "@/features/checkout/signing";
import { cookieOptions } from "@/features/customize/session";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { identityFromHeaders, parseIdentity, purgeRun, registerRun, requireRun, type RunIdentity } from "@/lib/acceptance/runs";
import { issueMockSession, mockSessionCookie } from "@/lib/adapters/admin-auth/mock";
import { runJobs } from "@/lib/jobs/runner";
import { regionKey } from "@/lib/contracts";
import { reconcileType } from "./card";
import { chains } from "./model";
import { rateMicros } from "./quote-rate";
import { fixture, fixtureData, fixtureSamples, minute, moduleId, system, withDatabase } from "./store";

const namespace = { runId: z.string(), owner: z.string(), origin: z.url(), expiresAt: z.iso.datetime() };
export const seedInput = z.strictObject({ ...namespace, clock: z.iso.datetime(), input: z.strictObject({
  region: regionKey.exclude(["cn"]).default("global"),
  orderAmount: z.int().min(1).max(1_000_000).default(2500), orderCount: z.int().min(1).max(2).default(1),
  stripeSigningValue: z.uuid().optional(), usdcUsdRate: z.number().min(0.1).max(10).optional(),
  cryptoChain: chains.default("sepolia"), cryptoTransactions: z.array(fixtureSamples).max(fixtureSamples.options.length).default([]),
  refundTransaction: z.boolean().optional(),
}) });
export const cleanupInput = z.strictObject({ ...namespace, expiredOnly: z.boolean() });
export const controlInput = z.strictObject({ clock: z.iso.datetime().optional(), runJobs: z.literal(reconcileType).optional(),
  fault: z.discriminatedUnion("adapter", [
    z.object({ adapter: z.literal("stripe"), mode: z.enum(["paid-without-webhook", "unreachable", "expired"]) }),
    z.object({ adapter: z.literal("payment-transaction"), mode: z.literal("abort-once-before-commit") }),
    z.object({ adapter: z.literal("competing-payment"), mode: z.literal("confirmed") }),
  ]).optional() });
const fixtureCookie = "indigo_payments_run";

export const fixtureAccess = (request: Request) => available() && Boolean(authorizeFixture(request, moduleId));
export const activeRun = (request: Request) => requireRun(moduleId, identityFromHeaders(request.headers));
const hash = (chain: z.infer<typeof chains>) => (chain === "sepolia" ? "0x" : "") + randomBytes(32).toString("hex");

const lockRun = async (db: import("pg").PoolClient, id: string) => {
  await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["payments:run:" + id]);
};

export async function seed(run: RunIdentity, data: z.infer<typeof seedInput>) {
  await registerRun(moduleId, run, new Date(data.expiresAt));
  return withDatabase(system, async (db) => {
    await lockRun(db, run.runId);
    let config = await fixture(db, run.runId);
    if (!config) {
      const now = new Date(data.clock);
      config = fixtureData.parse({
        clock: data.clock, signingValue: data.input.stripeSigningValue,
        usdcUsdRateMicros: data.input.usdcUsdRate === undefined ? undefined : rateMicros(data.input.usdcUsdRate),
        txs: Object.fromEntries(data.input.cryptoTransactions.map((sample) => [hash(data.input.cryptoChain), sample])),
        refundHash: data.input.refundTransaction ? hash(data.input.cryptoChain) : undefined,
      });
      await db.query(`
        insert into payment_events (acceptance_run, provider_event_id, kind, received_at, fixture)
        values ($1,$2,'fixture',$3,$4)
      `, [run.runId, "fixture:" + run.runId, now, config]);
      for (let index = 0; index < data.input.orderCount; index++) {
        await insertOrder(db, {
          cartId: randomUUID(), owner: run.owner, run: run.runId, email: "buyer@example.invalid",
          quote: { country: "US", region: data.input.region, items: [{ category: "scarf", weightKg: 0.2 }],
            domesticLeg: 0, internationalLeg: 0, currency: "USD", total: 0, fx: 1, billableGrams: 500,
            quotedAt: data.clock, expiresAt: new Date(now.getTime() + 15 * minute).toISOString() },
          preview: fixturePreview(randomUUID(), now), size: "standard", quantity: 1,
          price: { usd: data.input.orderAmount, cny: 0 }, now: new Date(now.getTime() + index),
          seed: { id: randomUUID(), status: "pending_payment", isTest: false },
        });
      }
    }
    const { rows } = await db.query<{ id: string }>("select id from orders where acceptance_run = $1 and owner_key = $2 order by created_at", [run.runId, run.owner]);
    return {
      ids: { order: rows[0]?.id, order2: rows[1]?.id,
        ...Object.fromEntries(Object.entries(config.txs).map(([value, name]) => [name, value])), refundHash: config.refundHash },
      resources: { database: "payments-test-db", blob: "payments-mock-media" },
    };
  });
}

export async function setPaymentFixtureSession(run: RunIdentity, actor: z.infer<typeof fixtureActors>) {
  const jar = await cookies();
  for (const cookie of jar.getAll()) if (cookie.name.startsWith("indigo_order_")) jar.delete(cookie.name);
  jar.delete(mockSessionCookie);
  jar.delete(fixtureCookie);
  if (actor === "buyer-a") {
    const { rows } = await withDatabase(system, (db) =>
      db.query<{ id: string }>("select id from orders where acceptance_run = $1 and owner_key = $2", [run.runId, run.owner]));
    for (const { id } of rows) await grantOrderAccess(id);
  }
  if (actor === "admin" || actor.startsWith("maker-")) {
    jar.set(mockSessionCookie, issueMockSession(actor === "admin" ? "admin" : "maker", process.env.JOBS_SHARED_SECRET ?? ""), cookieOptions(1800));
    jar.set(fixtureCookie, signPayload(fixtureCookie, run), cookieOptions(1800));
  }
}

export async function adminFixture() {
  if (process.env.TARGET_KIND !== "test") return undefined;
  const value = verifyPayload(fixtureCookie, (await cookies()).get(fixtureCookie)?.value);
  const identity = z.object({ runId: z.string(), owner: z.string() }).safeParse(value).data;
  return identity ? requireRun(moduleId, parseIdentity(identity)) : undefined;
}

export async function controls(run: RunIdentity, input: z.infer<typeof controlInput>) {
  const now = await withDatabase(system, async (db) => {
    const config = await fixture(db, run.runId, true);
    if (!config) return null;
    const next = {
      ...config, clock: input.clock ?? config.clock,
      stripeFault: input.fault?.adapter === "stripe" ? input.fault.mode : config.stripeFault,
      abortPayment: input.fault?.adapter === "payment-transaction" ? true : config.abortPayment,
    };
    await db.query("update payment_events set fixture = $2 where provider_event_id = $1", ["fixture:" + run.runId, next]);
    return new Date(next.clock);
  });
  if (now && input.fault?.adapter === "competing-payment") {
    const { rows: [order] } = await withDatabase(system, (db) => db.query<{ id: string; base_usd_cents: number }>(`
      select id, base_usd_cents from orders where acceptance_run = $1 and owner_key = $2 order by created_at limit 1
    `, [run.runId, run.owner]));
    if (!order || !(await transitionOrder({ payment: {
      orderId: order.id, method: "paypal", currency: "USD", amount: order.base_usd_cents,
      providerEventId: "fixture-payment:" + order.id, signatureVerified: true, receivedAt: now.toISOString(),
    } })).ok) throw new Error("Could not seed the competing payment.");
  }
  if (now && input.runJobs) await runJobs(now, { types: [reconcileType], acceptanceRun: run.runId });
}

export async function state(run: RunIdentity) {
  const paymentSignals = await listOrderSignals("paid_unconfirmed");
  return withDatabase(system, async (db) => {
    const orders = await db.query<{ id: string }>(`
      select id, status as state, version, is_test as "isTest" from orders where acceptance_run = $1 and owner_key = $2 order by created_at
    `, [run.runId, run.owner]);
    const claimed = orders.rows.map(({ id }) => id);
    const payments = await db.query(`
      select order_id as "orderId", status, amount, currency from payments where order_id = any($1::uuid[])
    `, [claimed]);
    const archived = await db.query(`
      select provider_id as "attemptId", status from stripe_attempt_history where order_id = any($1::uuid[]) order by archived_at
    `, [claimed]);
    const events = await db.query<{ id: string }>(`
      select provider_event_id as "eventId", id from payment_events where acceptance_run = $1 and kind <> 'fixture' order by received_at
    `, [run.runId]);
    const audits = await db.query("select event_kind as kind, id from audit_log where subject_id = $1", [run.runId]);
    const outbox = await db.query("select kind from notifications_outbox where order_id = any($1::text[]) order by created_at", [claimed]);
    const orderEvents = await db.query(`
      select to_state as "to" from order_events where order_id = any($1::uuid[]) and kind = 'order_transitioned' order by at
    `, [claimed]);
    const exceptions = await db.query("select exception_code as code from payments where order_id = any($1::uuid[]) and exception_code is not null", [claimed]);
    const quotes = await db.query(`
      select id, receiving_address as address, amount_atomic as "amountAtomic", tail_atomic as "tailAtomic"
      from crypto_quotes where order_id = any($1::uuid[]) order by valid_from
    `, [claimed]);
    const submissions = await db.query(`
      select s.tx_hash as hash, s.order_id as "orderId", s.code from crypto_submissions s
      join crypto_quotes q on q.id = s.quote_id where q.order_id = any($1::uuid[])
    `, [claimed]);
    const refunds = await db.query(`
      select r.id, r.status, r.amount_atomic as "amountAtomic", r.address, r.tx_hash as "txHash" from crypto_refunds r
      join crypto_submissions s on s.tx_hash = r.submission_hash
      join crypto_quotes q on q.id = s.quote_id where q.order_id = any($1::uuid[])
    `, [claimed]);
    const unmatched = await db.query("select tx_hash as hash from crypto_unmatched_transfers where acceptance_run = $1", [run.runId]);
    const stripeRefundReviews = await db.query(`
      select provider_id as "attemptId", exception_code as code from payments
      where order_id = any($1::uuid[]) and method = 'stripe' and exception_code = 'stripe_manual_refund_required'
      union all
      select provider_id as "attemptId", exception_code as code from stripe_attempt_history
      where order_id = any($1::uuid[]) and exception_code = 'stripe_manual_refund_required'
    `, [claimed]);
    const signals = paymentSignals.filter((signal) => claimed.includes(signal.orderId));
    return {
      ...Object.fromEntries(Object.entries({ orders, payments, archived, events, audits, outbox, orderEvents, exceptions, quotes,
        submissions, refunds, unmatched, stripeRefundReviews }).map(([key, result]) => [key, result.rows])),
      signals,
    };
  });
}

export async function cleanup(input: z.infer<typeof cleanupInput>) {
  const run = parseIdentity(input);
  if (!run) return false;
  const result = await withDatabase(system, async (db) => {
    await lockRun(db, run.runId);
    const registration = await db.query<{ expires_at: Date }>(
      "select expires_at from acceptance_runs where run_id = $1 and owner = $2 and module = $3", [run.runId, run.owner, moduleId]);
    const expires = registration.rows[0]?.expires_at?.getTime();
    if (!expires || (input.expiredOnly && expires > Date.now())) return "skip";
    if (expires !== Date.parse(input.expiresAt)) return "invalid";
    const { rows } = await db.query<{ id: string }>("select id from orders where acceptance_run = $1 and owner_key = $2", [run.runId, run.owner]);
    const orderIds = rows.map(({ id }) => id);
    await db.query(`
      delete from audit_log where subject_id = any($1::text[]) or subject_id = $2
        or subject_id in (select id::text from payment_events where acceptance_run = $2)
    `, [orderIds, run.runId]);
    await db.query("delete from notifications_outbox where order_id = any($1::text[])", [orderIds]);
    await db.query(`
      delete from audit_log where event_kind in ('crypto_refund_approved','crypto_refund_recorded')
        and subject_id in (select r.id::text from crypto_refunds r
          join crypto_submissions s on s.tx_hash = r.submission_hash
          join crypto_quotes q on q.id = s.quote_id where q.order_id = any($1::uuid[]))
    `, [orderIds]);
    await db.query("delete from payment_events where acceptance_run = $1", [run.runId]);
    await db.query("delete from orders where id = any($1::uuid[])", [orderIds]);
    return "purge";
  });
  if (result === "purge") await purgeRun(run);
  return result !== "invalid";
}
