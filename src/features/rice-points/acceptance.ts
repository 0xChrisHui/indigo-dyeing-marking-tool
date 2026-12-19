import "server-only";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { available, fixtureActors, grantOrderAccess } from "@/features/checkout/session";
import { transitionOrder } from "@/features/checkout";
import { fixturePreview, insertOrder } from "@/features/checkout/orders";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { identityFromHeaders, parseIdentity, purgeRun, registerRun, requireRun, type RunIdentity } from "@/lib/acceptance/runs";
import { regionKey } from "@/lib/contracts";
import { withDatabase } from "@/lib/db/server";
import { runJobs } from "@/lib/jobs/runner";
import { faults, fixtureConfig, intentRow, minute, moduleId, reconcileType, system } from "./model";
import { lock } from "./store";
import { scanReconciliation } from "./reconciliation-queue";
import sampleAddress from "../../../e2e/features/rice-points/fixtures/mainland-address.json";

const namespace = { runId: z.string(), owner: z.string(), origin: z.url(), expiresAt: z.iso.datetime() };
export const seedInput = z.strictObject({ ...namespace, clock: z.iso.datetime(), input: z.strictObject({
  cnyTotal: z.int().min(1).max(1_000_000).default(1234),
  orderRegion: regionKey.default("cn"),
}) });
export const cleanupInput = z.strictObject({ ...namespace, expiredOnly: z.boolean() });
export const controlInput = z.strictObject({
  clock: z.iso.datetime().optional(), runJobs: z.literal(reconcileType).optional(),
  fault: z.object({ adapter: z.literal(moduleId), mode: faults }).optional(),
  checkoutAction: z.enum(["stripe-paid", "cancel"]).optional(),
});
export const sessionInput = z.strictObject({ actor: fixtureActors });

export const fixtureAccess = (request: Request) => available() && Boolean(authorizeFixture(request, moduleId));
export const activeRun = (request: Request) => requireRun(moduleId, identityFromHeaders(request.headers));

export async function activeCashierRun(orderId: string) {
  const identity = await withDatabase(system, async (db) => {
    const { rows } = await db.query("select acceptance_run as \"runId\", owner_key as owner from orders where id=$1", [orderId]);
    return parseIdentity(rows[0] ?? {});
  });
  return requireRun(moduleId, identity);
}

export async function seed(run: RunIdentity, data: z.infer<typeof seedInput>) {
  await registerRun(moduleId, run, new Date(data.expiresAt));
  const id = await withDatabase(system, async (db) => {
    await lock(db, "run:" + run.runId);
    const prior = await db.query<{ id: string }>("select id from orders where acceptance_run = $1 and owner_key = $2", [run.runId, run.owner]);
    if (prior.rows[0]) return prior.rows[0].id;
    const now = new Date(data.clock);
    const region = data.input.orderRegion;
    const domestic = region === "cn";
    const order = await insertOrder(db, {
      cartId: randomUUID(), owner: run.owner, run: run.runId, email: "buyer@example.invalid",
      quote: { country: domestic ? "CN" : "US", region, items: [{ category: "scarf", weightKg: 0.2 }],
        domesticLeg: 0, internationalLeg: 0, currency: domestic ? "CNY" : "USD", total: 0, fx: domestic ? 6.7 : 1,
        cnDestination: domestic ? "mainland" : undefined, billableGrams: 500,
        quotedAt: data.clock, expiresAt: new Date(now.getTime() + 15 * minute).toISOString() },
      preview: fixturePreview(randomUUID(), now), size: "standard", quantity: 1,
      price: { usd: 2500, cny: data.input.cnyTotal }, now,
      address: domestic ? sampleAddress : undefined,
      seed: { id: randomUUID(), status: "pending_payment", isTest: false },
    });
    await db.query(`insert into rice_intents (order_id, attempt, external_order_id, status, created_at, fixture)
      values ($1,1,$2,'creating',$3,$4)`, [order.id, order.id, now, { clock: data.clock, origin: data.origin }]);
    return order.id;
  });
  return { ids: { order: id }, resources: { database: "test", blob: "mock" } };
}

async function ordersForRun(run: RunIdentity) {
  return withDatabase(system, (db) => db.query<{ id: string }>(
    "select id from orders where acceptance_run = $1 and owner_key = $2", [run.runId, run.owner]));
}

export async function signIn(run: RunIdentity, actor: z.infer<typeof fixtureActors>) {
  const { rows } = await ordersForRun(run);
  const jar = await cookies();
  for (const { id } of rows) {
    jar.delete("indigo_order_" + id);
    if (actor === "buyer-a") await grantOrderAccess(id);
  }
}

export async function controls(run: RunIdentity, data: z.infer<typeof controlInput>) {
  const fixture = await withDatabase(system, async (db) => {
    const { rows } = await db.query(`select r.order_id, r.fixture from rice_intents r join orders o on o.id=r.order_id
      where o.acceptance_run=$1 and o.owner_key=$2 and r.attempt=1`, [run.runId, run.owner]);
    if (!rows[0]) return null;
    await lock(db, "order:" + z.uuid().parse(rows[0].order_id));
    const updated = await db.query(`update rice_intents set fixture=fixture || $2::jsonb where order_id=$1 and attempt=1 returning fixture`,
      [rows[0].order_id, JSON.stringify({ clock: data.clock, fault: data.fault?.mode })]);
    return { orderId: z.uuid().parse(rows[0].order_id), clock: fixtureConfig.parse(updated.rows[0]?.fixture).clock };
  });
  if (!fixture) return;
  if (data.checkoutAction) {
    await withDatabase(system, async (db) => {
      const { rows } = await db.query("select version, base_cny_cents from orders where id=$1 and acceptance_run=$2 and owner_key=$3",
        [fixture.orderId, run.runId, run.owner]);
      const order = z.object({ version: z.int(), base_cny_cents: z.int().positive() }).parse(rows[0]);
      const result = await transitionOrder(data.checkoutAction === "stripe-paid" ? {
        payment: {
          orderId: fixture.orderId, method: "stripe", amount: order.base_cny_cents, currency: "CNY",
          providerEventId: "stripe-fixture:" + fixture.orderId, signatureVerified: true, receivedAt: fixture.clock,
        },
      } : {
        buyerCancellation: { orderId: fixture.orderId, owner: run.owner, expectedVersion: order.version, redeemed: false },
      }, db);
      if (!result.ok) throw new Error("Could not advance the synthetic checkout order.");
    });
  }
  if (data.runJobs) {
    const now = new Date(fixture.clock);
    await scanReconciliation(now, run.runId);
    await runJobs(now, { types: [reconcileType], acceptanceRun: run.runId });
  }
}

export async function state(run: RunIdentity) {
  return withDatabase(system, async (db) => {
    const { rows: orders } = await db.query<{ id: string }>(
      'select id, status as state, is_test as "isTest", version from orders where acceptance_run=$1 and owner_key=$2',
      [run.runId, run.owner]);
    const ids = orders.map(({ id }) => id);
    const rows = await db.query("select * from rice_intents where order_id=any($1::uuid[]) order by attempt", [ids]);
    const attempts = z.array(intentRow).parse(rows.rows);
    const intents = attempts.filter((row) => row.provider_id !== null).map((row) => ({
      id: row.provider_id, amount: row.amount, status: row.refund_status ?? row.status, externalOrderId: row.external_order_id,
    }));
    const mockCalls = attempts.flatMap((row) => Object.entries(row.mock_posts).map(([status, amount]) => ({
      method: "POST", externalOrderId: row.external_order_id, amount, status: Number(status),
    })));
    const orderEvents = await db.query(`select to_state as "to" from order_events
      where order_id=any($1::uuid[]) and kind='order_transitioned' order by at`, [ids]);
    const outbox = await db.query("select kind from notifications_outbox where order_id=any($1::text[])", [ids]);
    const production = await db.query<{ id: string }>(`select id from orders where id=any($1::uuid[])
      and not is_test and status in ('paid','maker_review','in_production')`, [ids]);
    const manualRefunds = attempts.filter((row) => row.refund_status).map((row) => ({
      reason: row.refund_status, transactionId: row.refund_transaction_id,
    }));
    const refundSignals = await db.query("select kind from order_signals where order_id=any($1::uuid[])", [ids]);
    const reconcileJobs = await db.query(
      "select status, attempts from tasks where task_type=$1 and acceptance_run=$2 order by run_after, id", [reconcileType, run.runId]);
    return { orders, intents, mockCalls, orderEvents: orderEvents.rows, outbox: outbox.rows, manualRefunds, refundSignals: refundSignals.rows,
      productionQueue: production.rows.map(({ id }) => id), reconcileJobs: reconcileJobs.rows };
  });
}

export async function cleanup(data: z.infer<typeof cleanupInput>) {
  const run = parseIdentity(data);
  if (!run) return false;
  const result = await withDatabase(system, async (db) => {
    await lock(db, "run:" + run.runId);
    const registration = await db.query<{ expires_at: Date }>(
      "select expires_at from acceptance_runs where run_id=$1 and owner=$2 and module=$3", [run.runId, run.owner, moduleId]);
    const expires = registration.rows[0]?.expires_at.getTime();
    if (!expires || (data.expiredOnly && expires > Date.now())) return "skip";
    if (expires !== Date.parse(data.expiresAt)) return "invalid";
    const { rows } = await db.query<{ id: string }>("select id from orders where acceptance_run=$1 and owner_key=$2", [run.runId, run.owner]);
    const ids = rows.map(({ id }) => id);
    for (const id of ids) await lock(db, "order:" + id);
    await db.query("delete from audit_log where subject_id=any($1::text[])", [ids]);
    await db.query("delete from notifications_outbox where order_id=any($1::text[])", [ids]);
    await db.query("delete from orders where id=any($1::uuid[])", [ids]);
    return "purge";
  });
  if (result === "purge") await purgeRun(run);
  return result !== "invalid";
}
