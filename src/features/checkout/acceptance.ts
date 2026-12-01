import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { deriveRun } from "@/lib/acceptance/derive";
import { identityFromHeaders, parseIdentity, purgeRun, registerRun, requireRun, type RunIdentity } from "@/lib/acceptance/runs";
import { orderStatus, regionKey } from "@/lib/contracts";
import { withDatabase } from "@/lib/db/server";
import { runJobs } from "@/lib/jobs/runner";
import { adminFixtureOrder, adminFixturePreview, authorizeAdminFixtureOrder } from "./admin-fixture-order";
import { fixtureConfig, fixtureSettings, lockFixture, readFixture } from "./fixture-config";
import type { QuoteInput } from "./input";
import { confirmationLookupPath } from "./lookup";
import { fixturePreview, insertOrder } from "./orders";
import { available, fixtureBuyerOwner } from "./session";
import { shippingQuote } from "./shipping";
import { buyerOrder, deadlineJobs, orderRow, system } from "./store";

const moduleId = "checkout";
const namespace = { runId: z.string(), owner: z.string(), origin: z.url(), expiresAt: z.iso.datetime() };
export const seedInput = z.strictObject({
  ...namespace, clock: z.iso.datetime(),
  input: fixtureSettings.extend({
    orderState: orderStatus.optional(), isTest: z.boolean().optional(), adminOrder: adminFixtureOrder.optional(),
  }).refine(({ adminOrder, orderState }) => !adminOrder || Boolean(orderState), "The extended fixture requires an order state."),
});
export const controlsInput = z.strictObject({
  clock: z.iso.datetime().optional(),
  runJobs: z.enum(["checkout.scan", ...deadlineJobs]).optional(),
});
export const cleanupInput = z.strictObject({ ...namespace, expiredOnly: z.boolean() });

export function fixtureAccess(request: Request) {
  return available() && Boolean(authorizeFixture(request, moduleId));
}

export function activeRun(request: Request) {
  return requireRun(moduleId, identityFromHeaders(request.headers));
}

export async function seedRun(run: RunIdentity, data: z.infer<typeof seedInput>, request?: Request) {
  const { adminOrder, orderState, isTest } = data.input;
  if (adminOrder) {
    if (!available() || !await authorizeAdminFixtureOrder(request, run, adminOrder)) return null;
  } else {
    await registerRun(moduleId, run, new Date(data.expiresAt));
  }
  const owner = fixtureBuyerOwner(run, adminOrder?.buyer ?? "buyer-a");
  return withDatabase(system, async (db) => {
    await lockFixture(db, run.runId);
    const now = new Date(data.clock);
    const config = fixtureConfig.parse({
      ...fixtureSettings.parse({ usRateCentsPerKg: data.input.usRateCentsPerKg, pauseDays: data.input.pauseDays }),
      clock: data.clock, cart: randomUUID(), preview: randomUUID(),
    });
    const stored = await readFixture(db, run.runId);
    const { cart: primaryCart, preview } = stored ?? config;
    const cart = adminOrder?.slot ? deriveRun(run, "checkout-order-two").runId.slice(4) : primaryCart;
    const media = adminOrder?.media;
    const snapshot = media ? await adminFixturePreview(db, adminOrder.parent, media) : fixturePreview(preview, now);
    if (!snapshot) return null;
    const ids: Record<string, string> = { cart, preview: snapshot.previewId };
    if (orderState) {
      const existing = await db.query<{ id: string; preview_id: string }>(
        "select id, preview_id from orders where acceptance_run = $1 and owner_key = $2 and cart_id = $3",
        [run.runId, owner, cart],
      );
      if (existing.rows[0]) {
        if (adminOrder && existing.rows[0].preview_id !== ids.preview) return null;
        return seedResult({ ...ids, order: existing.rows[0].id });
      }
    }
    if (!stored) {
      await db.query("insert into order_events (acceptance_run, kind, at, detail) values ($1,'fixture',$2,$3)",
        [run.runId, now, config]);
    }
    if (orderState) {
      const shipping = adminOrder?.shipping;
      const destination = shipping?.destination;
      const quoteInput: QuoteInput = destination
        ? { region: "cn", country: destination === "mainland" ? "CN" : "HK", cnDestination: destination, category: "scarf", quantity: 1 }
        : { region: "us", country: "US", category: "scarf", quantity: 1 };
      const rate = destination ? undefined : config.usRateCentsPerKg;
      const quote = await shippingQuote(db, quoteInput, now, rate);
      if (!quote) throw new Error("Synthetic shipping rate is unavailable.");
      const order = await insertOrder(db, {
        cartId: cart, owner, run: run.runId, email: "buyer@example.invalid", quote, preview: snapshot, address: shipping?.address,
        size: "standard", quantity: 1, price: { usd: 2500, cny: 16800 }, now,
        seed: { id: randomUUID(), status: orderState, isTest: isTest ?? false },
      });
      ids.order = order.id;
    }
    return seedResult(ids);
  });
}

function seedResult(ids: Record<string, string>) {
  return { ids, resources: { database: "checkout-test-db", blob: "checkout-mock-media" } };
}

export async function runState(run: RunIdentity) {
  return withDatabase(system, async (db) => {
    const { rows } = await db.query(`
      select o.*, c.refund_basis_points from orders o left join cancellations c on c.order_id = o.id
      where o.acceptance_run = $1 and o.owner_key = $2 order by o.created_at, o.id
    `, [run.runId, run.owner]);
    const orders = rows.map((value) => {
      const row = orderRow.parse(value);
      return { ...buyerOrder(row), previewId: row.preview_id, previewSnapshot: row.preview_snapshot, confirmations: row.confirmations };
    });
    const emails = await db.query(`
      select n.kind, o.region_key, o.id, o.tracking_number from notifications_outbox n join orders o on o.id::text = n.order_id
      where o.acceptance_run = $1 and o.owner_key = $2
        and n.kind in ('order_confirmation','payment_confirmed','order_review_approved','order_review_rejected','order_shipped','order_delayed','order_refund')
      order by n.created_at, n.id
    `, [run.runId, run.owner]);
    const tokens = await db.query(`
      select t.consumed_at is not null as consumed, t.token_hash ~ '^[a-f0-9]{64}$' as "storedAsHash"
      from order_tokens t join orders o on o.id = t.order_id where o.acceptance_run = $1 and o.owner_key = $2
      order by o.created_at, o.id
    `, [run.runId, run.owner]);
    const audits = await db.query(`
      select e.kind as action, e.reason from order_events e join orders o on o.id = e.order_id
      where o.acceptance_run = $1 and o.owner_key = $2 order by e.at, e.id
    `, [run.runId, run.owner]);
    return {
      orders,
      emails: emails.rows.map(({ kind, region_key, id, tracking_number }) => ({
        kind, trackingNumber: kind === "order_shipped" ? tracking_number : undefined, lookupPath: kind === "order_confirmation" ? confirmationLookupPath(regionKey.parse(region_key), z.uuid().parse(id)) : undefined,
      })),
      orderTokens: tokens.rows,
      audits: audits.rows,
    };
  });
}

export async function setControls(run: RunIdentity, input: z.infer<typeof controlsInput>) {
  const clock = await withDatabase(system, async (db) => {
    await lockFixture(db, run.runId);
    const fixture = await readFixture(db, run.runId);
    if (!fixture) return null;
    if (input.clock) {
      await db.query("update order_events set detail = detail || $2::jsonb where acceptance_run = $1 and kind = 'fixture'",
        [run.runId, { clock: input.clock }]);
    }
    return new Date(input.clock ?? fixture.clock);
  });
  if (clock && input.runJobs) {
    await runJobs(clock, { types: input.runJobs === "checkout.scan" ? deadlineJobs : [input.runJobs], acceptanceRun: run.runId });
  }
}

export async function cleanupRun(data: z.infer<typeof cleanupInput>) {
  const run = parseIdentity(data);
  if (!run) return false;
  const result = await withDatabase(system, async (db) => {
    await lockFixture(db, run.runId);
    const { rows } = await db.query<{ expires_at: Date }>(
      "select expires_at from acceptance_runs where run_id = $1 and owner = $2 and module = $3", [run.runId, run.owner, moduleId]);
    const expires = rows[0]?.expires_at;
    if (!expires || (data.expiredOnly && expires.getTime() > Date.now())) return "noop";
    if (expires.getTime() !== Date.parse(data.expiresAt)) return "invalid";
    const ids = await db.query<{ id: string }>("select id from orders where acceptance_run = $1 and owner_key = any($2::text[])",
      [run.runId, [run.owner, fixtureBuyerOwner(run, "buyer-b")]]);
    const orderIds = ids.rows.map(({ id }) => id);
    await db.query("delete from notifications_outbox where order_id = any($1::text[])", [orderIds]);
    await db.query("delete from audit_log where subject_id = any($1::text[])", [orderIds]);
    await db.query("delete from orders where id = any($1::uuid[])", [orderIds]);
    await db.query("delete from order_events where acceptance_run = $1 and kind = 'fixture'", [run.runId]);
    return "purge";
  });
  if (result === "purge") await purgeRun(run);
  return result !== "invalid";
}
