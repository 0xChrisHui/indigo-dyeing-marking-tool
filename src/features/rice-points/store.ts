import "server-only";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { orderStatus } from "@/lib/contracts";
import { withDatabase } from "@/lib/db/server";
import { resolveAdapter } from "@/lib/adapters/resolver";
import { transitionOrder } from "@/features/checkout";
import { Conflict, isDemoAdapter } from "./adapters/sandbox";
import { mockAsset, mockCreate, mockLookup, mockPath, mockPayee } from "./adapters/mock";
import { calculatedPoints, checkoutUrl, confirmedTransaction, fixtureConfig, intentRow, matchesIntent, minute, positiveInteger, reconcileType, system,
  type IntentRow, type ProviderIntent } from "./model";

const orderRow = z.object({
  status: orderStatus, region_key: z.string(), base_cny_cents: z.int().nonnegative().nullable(), acceptance_run: z.string().nullable(),
});
const privateHeaders = { "Cache-Control": "private, no-store" };
export const riceJson = (body: unknown, status = 200) => Response.json(body, { status, headers: privateHeaders });

export async function lock(db: PoolClient, key: string) {
  await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["rice:" + key]);
}

async function configFor(db: PoolClient, orderId: string) {
  const { rows } = await db.query("select fixture from rice_intents where order_id = $1 and attempt = 1", [orderId]);
  return rows[0] ? fixtureConfig.nullable().parse(rows[0].fixture) : null;
}

async function pricing(db: PoolClient) {
  const { rows } = await db.query<{ setting_key: string; value: unknown }>(
    "select setting_key, value from settings where setting_key in ('rice_demo_amount','rice_per_cny')");
  const values = new Map(rows.map(({ setting_key, value }) => [setting_key, value]));
  return {
    ricePerCny: z.number().positive().safeParse(values.get("rice_per_cny")).data ?? 10,
    amount: String(positiveInteger.safeParse(values.get("rice_demo_amount")).data ?? 10),
  };
}

async function orderForRice(db: PoolClient, id: string, forUpdate = false) {
  const { rows } = await db.query("select status, region_key, base_cny_cents, acceptance_run from orders where id = $1" +
    (forUpdate ? " for update" : ""), [id]);
  return rows[0] ? orderRow.parse(rows[0]) : null;
}

export function quote(id: string) {
  return withDatabase(system, async (db) => {
    const order = await orderForRice(db, id);
    if (!order) return riceJson({ code: "not_found" }, 404);
    if (order.region_key !== "cn" || order.base_cny_cents === null) return riceJson({ code: "rice_cn_only" }, 422);
    const fixture = await configFor(db, id);
    const { amount, ricePerCny } = await pricing(db);
    const expiresAt = new Date((fixture ? Date.parse(fixture.clock) : Date.now()) + 15 * minute).toISOString();
    return riceJson({
      cnyTotal: order.base_cny_cents, ricePerCny, calculated: calculatedPoints(order.base_cny_cents, ricePerCny),
      amount, assetKind: "demo", expiresAt,
    });
  });
}

async function provider() {
  const resolved = await resolveAdapter("rice-points");
  if (resolved.mode === "mock") return { mode: "mock" as const, adapter: resolved.implementation, asset: mockAsset, payee: mockPayee };
  const adapter = resolved.implementation;
  return isDemoAdapter(adapter) ? { mode: "sandbox" as const, adapter, asset: adapter.asset, payee: adapter.payee } : null;
}

async function reserve(orderId: string, service: NonNullable<Awaited<ReturnType<typeof provider>>>) {
  return withDatabase(system, async (db) => {
    await lock(db, "order:" + orderId);
    const order = await orderForRice(db, orderId, true);
    if (!order) return { response: riceJson({ code: "not_found" }, 404) };
    if (order.region_key !== "cn") return { response: riceJson({ code: "rice_cn_only" }, 422) };
    if (order.status !== "pending_payment") return { response: riceJson({ code: "order_not_payable" }, 409) };
    const fixture = await configFor(db, orderId);
    if (service.mode === "mock" ? !fixture : order.acceptance_run !== null) {
      return { response: riceJson({ code: "rice_unavailable" }, 503) };
    }

    const latest = await db.query("select * from rice_intents where order_id = $1 order by attempt desc limit 1", [orderId]);
    const previous = latest.rows[0] ? intentRow.parse(latest.rows[0]) : null;
    if (previous?.status === "succeeded") return { response: riceJson({ code: "order_not_payable" }, 409) };
    if (previous?.amount && (previous.status === "creating" || previous.status === "pending")) {
      return { row: previous, fixture };
    }

    const { amount } = await pricing(db);
    const now = fixture ? new Date(fixture.clock) : new Date();
    const expires = new Date(now.getTime() + 30 * minute);
    const attempt = previous?.amount ? previous.attempt + 1 : 1;
    const externalId = attempt === 1 ? orderId : orderId + "-" + attempt;
    const { rows } = previous && !previous.amount
      ? await db.query(`update rice_intents set amount=$2, asset_id=$3, payee_id=$4, mode=$5, created_at=$6, expires_at=$7
          where id=$1 returning *`, [previous.id, amount, service.asset, service.payee, service.mode, now, expires])
      : await db.query(`insert into rice_intents (order_id, amount, asset_id, payee_id, mode, created_at, expires_at,
          attempt, external_order_id, status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'creating') returning *`,
        [orderId, amount, service.asset, service.payee, service.mode, now, expires, attempt, externalId]);
    return { row: intentRow.parse(rows[0]), fixture };
  });
}

async function queue(db: PoolClient, row: IntentRow, run: string | null, when: Date) {
  const key = [reconcileType, run, when.getTime(), row.id].filter((part) => part !== null).join(":");
  await db.query(`insert into tasks (task_type, idempotency_key, run_after, acceptance_run)
    values ($1,$2,$3,$4) on conflict (idempotency_key) do nothing`, [reconcileType, key, when, run]);
}

function unavailable() {
  return riceJson({ code: "rice_unavailable" }, 502);
}

export async function create(orderId: string): Promise<Response> {
  const service = await provider();
  if (!service) return unavailable();
  let reserved = await reserve(orderId, service);
  const prior = reserved.row;
  if (prior?.status === "pending" && prior.expires_at &&
      prior.expires_at.getTime() <= (reserved.fixture ? Date.parse(reserved.fixture.clock) : Date.now())) {
    const status = await reconcile(prior.id);
    if (status === "mismatch" || status === "unavailable") return unavailable();
    reserved = await reserve(orderId, service);
  }
  if (!reserved.row) return reserved.response;
  const { row, fixture } = reserved;
  if (!row.amount || service.mode !== row.mode || service.asset !== row.asset_id || service.payee !== row.payee_id) return unavailable();
  const request = { orderId: row.external_order_id, points: Number(row.amount),
    idempotencyKey: row.external_order_id + ":" + row.amount };
  let record: ProviderIntent | null = null;
  let conflict = false;
  const mock = service.mode === "mock" && fixture;
  try {
    if (mock) {
      conflict = mock.fault === "conflicting-amount-for-key" && row.provider_id !== null;
      if (!conflict) record = mockCreate((await service.adapter.createIntent(request)).id, row, mock.origin, mock.fault);
    } else if (service.mode === "sandbox") {
      record = (await service.adapter.createIntent(request)).record;
    }
  } catch (error) {
    conflict = error instanceof Conflict;
  }
  const origin = service.mode === "sandbox" ? service.adapter.origin : fixture?.origin;
  const path = service.mode === "sandbox" ? "/point-checkout/" : mockPath;
  const location = record && origin && matchesIntent(record, row) &&
    (record.status === "pending" || record.status === "succeeded") ? checkoutUrl(record.checkout_url, origin, path) : null;

  return withDatabase(system, async (db) => {
    await lock(db, "order:" + orderId);
    const order = await orderForRice(db, orderId, true);
    if (!order) return riceJson({ code: "not_found" }, 404);
    const { rows } = await db.query("select * from rice_intents where id = $1", [row.id]);
    if (!rows[0]) return unavailable();
    const current = intentRow.parse(rows[0]);
    if (mock) {
      const status = conflict ? "409" : location ? "201" : "502";
      await db.query("update rice_intents set mock_posts = mock_posts || $2::jsonb where id = $1",
        [row.id, JSON.stringify({ [status]: conflict ? String(BigInt(row.amount ?? "0") + 1n) : row.amount })]);
    }
    if (conflict) return riceJson({ code: "idempotency_conflict" }, 409);
    if (!record || !location || (current.provider_id && current.provider_id !== record.id)) return unavailable();
    if (order.status !== "pending_payment" || (current.status !== "creating" && current.status !== "pending")) {
      return riceJson({ code: "order_not_payable" }, 409);
    }
    if (current.status === "creating") {
      await lock(db, "provider:" + record.id);
      const used = await db.query("select 1 from rice_intents where provider_id=$1 and id<>$2", [record.id, row.id]);
      if (used.rowCount) return unavailable();
      await db.query("update rice_intents set provider_id=$2, checkout_url=$3, status='pending' where id=$1",
        [row.id, record.id, location]);
      await queue(db, row, order.acceptance_run, row.created_at);
    }
    return new Response(null, { status: 303, headers: { ...privateHeaders, Location: location } });
  });
}

export async function intentByProvider(id: string) {
  return withDatabase(system, async (db) => {
    const { rows } = await db.query("select * from rice_intents where provider_id = $1", [id]);
    return rows[0] ? intentRow.parse(rows[0]) : null;
  });
}

export function hasOpenIntent(orderId: string) {
  return withDatabase(system, async (db) => {
    const result = await db.query(
      "select 1 from rice_intents where order_id=$1 and amount is not null and status in ('creating','pending') limit 1",
      [orderId]);
    return Boolean(result.rowCount);
  });
}

export async function reconcile(id: string, scheduled = false) {
  const initial = await withDatabase(system, async (db) => {
    const { rows } = await db.query("select * from rice_intents where id = $1", [id]);
    if (!rows[0]) return null;
    const row = intentRow.parse(rows[0]);
    return { row, fixture: await configFor(db, row.order_id) };
  });
  if (!initial) return "missing";
  const { row, fixture } = initial;
  if (row.status !== "pending" || !row.provider_id) return row.status;
  const now = fixture ? new Date(fixture.clock) : new Date();
  const service = await provider();
  if (!service || service.mode !== row.mode ||
      (service.mode === "sandbox" && (service.asset !== row.asset_id || service.payee !== row.payee_id))) return "unavailable";
  let result: ProviderIntent | null;
  try {
    result = service.mode === "mock" ? await mockLookup(service.adapter, row, now, fixture?.fault)
      : (await service.adapter.lookupIntent(row.provider_id))?.record ?? null;
  } catch {
    return "unavailable";
  }

  return withDatabase(system, async (db) => {
    await lock(db, "order:" + row.order_id);
    const { rows } = await db.query("select * from rice_intents where id = $1", [id]);
    if (!rows[0]) return "missing";
    const current = intentRow.parse(rows[0]);
    if (current.status !== "pending") return current.status;
    await db.query("update rice_intents set last_checked_at = greatest(last_checked_at, $2) where id = $1", [id, now]);
    const order = await orderForRice(db, row.order_id);
    if (!order) return "missing";
    if (!result || !matchesIntent(result, current)) return "mismatch";
    if (result.status === "pending" && current.expires_at && now < current.expires_at) {
      if (scheduled) await queue(db, row, order.acceptance_run, new Date(now.getTime() + 5 * minute));
      return "pending";
    }
    if (result.status !== "succeeded") {
      const terminal = result.status === "canceled" ? "canceled" : "expired";
      await db.query("update rice_intents set status=$2 where id=$1", [id, terminal]);
      return terminal;
    }

    const transaction = confirmedTransaction(result);
    if (!transaction) return "mismatch";
    const eventId = "rice:" + createHash("sha256").update(transaction).digest("hex");
    await lock(db, eventId);
    const duplicate = await db.query("select 1 from rice_intents where transaction_id = $1 and id <> $2", [transaction, id]);
    if (duplicate.rowCount) return "mismatch";
    const amount = Number(current.amount);
    const settled = await transitionOrder({
      payment: { orderId: row.order_id, method: "rice", amount, currency: "CNY", providerEventId: eventId,
        signatureVerified: true, receivedAt: now.toISOString() },
      riceIntentAmount: amount,
    }, db);
    if (!settled.ok) {
      if (settled.reason === "payment_after_cancellation") {
        await db.query("update rice_intents set status='canceled' where id=$1", [id]);
        return "canceled";
      }
      return "mismatch";
    }
    await db.query("update rice_intents set status='succeeded', transaction_id=$2 where id=$1", [id, transaction]);
    return "succeeded";
  });
}
