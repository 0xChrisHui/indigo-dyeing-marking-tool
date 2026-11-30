import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { adminOrderAction, orderStatus, paymentEvent, type AdminOrderAction, type Order, type PaymentEvent } from "@/lib/contracts";
import { withDatabase } from "@/lib/db/server";
import { readFixture } from "../fixture-config";
import { audit, contractOrder, day, mockEmail, orderRow, scheduleDeadlines, system, type OrderRow } from "../store";
import { buyerCanCancel, refundBasisPoints, rejectionFor, riceAmountMatches } from "../transitions";

const shipment = z.strictObject({
  carrier: z.string().trim().min(1).max(80),
  trackingNumber: z.string().trim().regex(/^[A-Za-z0-9-]{1,80}$/),
});
type BuyerAction = { orderId: string; expectedVersion: number; owner?: string; redeemed: boolean };
// riceIntentAmount: for a Rice payment, the points the intent locked when it was created (rice-points records it).
export type OrderTransition = { payment: PaymentEvent; riceIntentAmount?: number } |
  { adminAction: AdminOrderAction; shipment?: z.infer<typeof shipment>; fixtureRun?: string } |
  { buyerCancellation: BuyerAction };
type Result = { ok: true; order: Order } | { ok: false; reason: string };

async function record(db: PoolClient, row: OrderRow, input: {
  kind: string; to: Order["status"]; at: Date; actor?: string; reason?: string; eventId?: string;
}) {
  await db.query(`
    insert into order_events (order_id, acceptance_run, kind, actor_id, from_state, to_state, reason, provider_event_id, at)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
  `, [row.id, row.acceptance_run, input.kind, input.actor ?? null, row.status, input.to, input.reason ?? null,
    input.eventId ?? null, input.at]);
  await audit(db, input.kind, row.id, input.at, input.actor);
}

async function pauseDays(db: PoolClient) {
  const { rows } = await db.query("select value, setting_key from settings where setting_key in ('order_pause_enabled','order_pause_days')");
  if (!rows.find((row) => row.setting_key === "order_pause_enabled")?.value) return 0;
  return z.int().min(0).max(365).safeParse(rows.find((row) => row.setting_key === "order_pause_days")?.value).data ?? 7;
}

async function paymentMatches(db: PoolClient, row: OrderRow, payment: PaymentEvent, riceIntentAmount?: number) {
  if (payment.method === "rice") {
    if (row.region_key !== "cn") return false;
    if (riceIntentAmount !== undefined) return riceAmountMatches(payment.amount, riceIntentAmount, 0);
    const { rows } = await db.query("select value from settings where setting_key = 'rice_demo_amount'");
    const demoPoints = z.int().positive().safeParse(rows[0]?.value).data ?? 10;
    return riceAmountMatches(payment.amount, undefined, demoPoints);
  }
  if (row.region_key === "cn") return payment.currency === "CNY" && payment.amount === row.base_cny_cents;
  return payment.currency === "USD" && payment.amount === row.base_usd_cents;
}

export async function transitionOrder(input: OrderTransition, transaction?: PoolClient): Promise<Result> {
  const payment = "payment" in input ? paymentEvent.safeParse(input.payment).data : undefined;
  const riceIntentAmount = "payment" in input ? input.riceIntentAmount : undefined;
  const admin = "adminAction" in input ? adminOrderAction.safeParse(input.adminAction).data : undefined;
  const buyer = "buyerCancellation" in input ? input.buyerCancellation : undefined;
  const id = z.uuid().safeParse(payment?.orderId ?? admin?.orderId ?? buyer?.orderId).data;
  const to = payment ? "paid" : buyer ? "cancelled" : orderStatus.safeParse(admin?.action).data;
  if (!id || !to) return { ok: false, reason: "invalid_transition" };

  async function apply(db: PoolClient, id: string, to: Order["status"]): Promise<Result> {
    if (payment) {
      await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["checkout:payment:" + payment.providerEventId]);
    }
    const { rows } = await db.query("select * from orders where id = $1 for update", [id]);
    if (!rows[0]) return { ok: false, reason: "not_found" };
    const row = orderRow.parse(rows[0]);
    if (buyer && !(buyer.redeemed || (buyer.owner && buyer.owner === row.owner_key))) return { ok: false, reason: "not_found" };
    if ("fixtureRun" in input && row.acceptance_run !== input.fixtureRun) return { ok: false, reason: "not_found" };
    const fixture = await readFixture(db, row.acceptance_run);
    const now = fixture ? new Date(fixture.clock) : payment ? new Date(payment.receivedAt) : new Date();
    const actor = admin?.actorId ?? (buyer ? "buyer" : payment?.method);
    const expectedVersion = admin?.expectedVersion ?? buyer?.expectedVersion;
    const carrier = "shipment" in input ? shipment.safeParse(input.shipment).data : undefined;

    if (payment) {
      if (!payment.signatureVerified) return { ok: false, reason: "unverified_payment" };
      const prior = await db.query<{ order_id: string; reason: string | null }>(
        "select order_id, reason from order_events where provider_event_id = $1", [payment.providerEventId]);
      const event = prior.rows[0];
      if (event) {
        if (event.order_id !== id) return { ok: false, reason: "duplicate_payment_event" };
        return event.reason ? { ok: false, reason: event.reason } : { ok: true, order: await contractOrder(db, row) };
      }
      if (!await paymentMatches(db, row, payment, riceIntentAmount)) return { ok: false, reason: "payment_mismatch" };
      if (row.paid_at && row.status !== "cancelled" && row.status !== "refunded") {
        await record(db, row, { kind: "payment_event_received", to: row.status, at: now, actor, eventId: payment.providerEventId });
        return { ok: true, order: await contractOrder(db, row) };
      }
    }
    const reason = expectedVersion !== undefined && expectedVersion !== row.version ? "version_conflict" :
      payment && (row.status === "cancelled" || row.status === "refunded") ? "payment_after_cancellation" :
      to === "shipped" && row.status === "in_production" && !carrier ? "invalid_shipment" :
      buyer && !buyerCanCancel(row.status) ? "invalid_transition" : rejectionFor(row.status, to, row.is_test);
    if (reason) {
      const kind = reason === "payment_after_cancellation" ? reason : "order_transition_rejected";
      await record(db, row, { kind, to, at: now, actor, reason, eventId: payment?.providerEventId });
      return { ok: false, reason };
    }

    const paidAt = to === "paid" ? now : row.paid_at;
    const shipBy = to === "paid"
      ? new Date(now.getTime() + (8 + (fixture?.pauseDays ?? await pauseDays(db))) * day)
      : row.promised_ship_by;
    // All supported payment channels in this phase are test adapters or sandbox channels.
    const isTest = row.is_test || Boolean(payment);
    const updated = await db.query(`
      update orders set status = $2, version = version + 1, paid_at = $3, promised_ship_by = $4,
        is_test = $5, carrier = coalesce($6, carrier), tracking_number = coalesce($7, tracking_number)
      where id = $1 returning *
    `, [id, to, paidAt, shipBy, isTest, to === "shipped" ? carrier?.carrier : null, to === "shipped" ? carrier?.trackingNumber : null]);
    const result = orderRow.parse(updated.rows[0]);
    await record(db, row, { kind: "order_transitioned", to, at: now, actor, eventId: payment?.providerEventId });
    if (to === "paid") {
      if (!result.is_test) await scheduleDeadlines(db, result);
      await mockEmail(db, id, "payment_confirmed", now);
    } else if (to === "cancelled") {
      const basis = refundBasisPoints(row.paid_at, now);
      await db.query("insert into cancellations (order_id, refund_basis_points, cancelled_at) values ($1,$2,$3)", [id, basis, now]);
      if (basis) await mockEmail(db, id, "order_refund", now);
      if (admin && row.status === "maker_review") await mockEmail(db, id, "order_review_rejected", now);
    } else if (to === "in_production") {
      await mockEmail(db, id, "order_review_approved", now);
    } else if (to === "shipped") {
      await mockEmail(db, id, "order_shipped", now);
    } else if (to === "refunded") {
      await mockEmail(db, id, "order_refund", now);
    }
    return { ok: true, order: await contractOrder(db, result) };
  }

  return transaction ? apply(transaction, id, to) : withDatabase(system, (db) => apply(db, id, to));
}
