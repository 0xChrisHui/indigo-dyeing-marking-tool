import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { order, orderStatus, previewSnapshot, regionKey } from "@/lib/contracts";
import { cnDestination, quoteDetails } from "./input";

export const system = { kind: "system" } as const;
export const day = 24 * 60 * 60_000;
export const orderRow = z.object({
  id: z.uuid(), owner_key: z.string(), acceptance_run: z.string().nullable(), region_key: regionKey,
  status: orderStatus, version: z.int().positive(), is_test: z.boolean(), buyer_email: z.email(),
  preview_id: z.uuid(), preview_snapshot: previewSnapshot,
  confirmations: z.tuple([z.literal(true), z.literal(true), z.literal(true)]),
  shipping: quoteDetails, base_usd_cents: z.int().nonnegative(), base_cny_cents: z.int().nonnegative().nullable(),
  display_currency: z.string(), fx: z.number().positive(), cn_destination: cnDestination.nullable(),
  paid_at: z.date().nullable(), promised_ship_by: z.date().nullable(),
  carrier: z.string().nullable(), tracking_number: z.string().nullable(),
  refund_basis_points: z.int().nullable().optional(),
});
export type OrderRow = z.infer<typeof orderRow>;

export async function contractOrder(db: PoolClient, row: OrderRow) {
  const { rows } = await db.query("select category, size, quantity from order_items where order_id = $1 order by line_number", [row.id]);
  return order.parse({
    orderId: row.id, status: row.status, version: row.version, isTest: row.is_test, items: rows,
    shipping: row.shipping, totals: { baseUSD: row.base_usd_cents, baseCNY: row.base_cny_cents ?? undefined },
    displayCurrency: row.display_currency, fx: row.fx, cnDestination: row.cn_destination ?? undefined,
    promisedShipBy: row.promised_ship_by?.toISOString() ?? null, previewSnapshotId: row.preview_id, buyerEmail: row.buyer_email,
  });
}

export function buyerOrder(row: OrderRow) {
  return {
    id: row.id, state: row.status, version: row.version, region: row.region_key, isTest: row.is_test,
    expectedShipAt: row.promised_ship_by?.toISOString() ?? null,
    cnDestination: row.cn_destination ?? undefined, refundBasisPoints: row.refund_basis_points ?? undefined,
    carrier: row.carrier, trackingNumber: row.tracking_number,
  };
}

export async function audit(db: PoolClient, kind: string, orderId: string, at: Date, actor?: string) {
  await db.query("insert into audit_log (event_kind, subject_id, created_at, actor_id) values ($1,$2,$3,$4)", [kind, orderId, at, actor ?? null]);
}

export async function mockEmail(db: PoolClient, orderId: string, kind: string, at: Date) {
  await db.query(`
    insert into notifications_outbox (kind, severity, order_id, summary, deduplication_key, created_at)
    values ($1, 'info', $2, 'Mock recipient: ***', $3, $4)
    on conflict (deduplication_key) do nothing
  `, [kind, orderId, kind + ":" + orderId, at]);
}

export const deadlineJobs = ["checkout.maker-review", "checkout.overdue"] as const;
export async function scheduleDeadlines(db: PoolClient, row: OrderRow) {
  if (!row.paid_at || !row.promised_ship_by) return;
  await db.query(`
    insert into tasks (task_type, idempotency_key, run_after, acceptance_run)
    values ($1, $2, $3, $7), ($4, $5, $6, $7)
    on conflict (idempotency_key) do nothing
  `, [deadlineJobs[0], deadlineKey(row, deadlineJobs[0]), new Date(row.paid_at.getTime() + 2 * day),
    deadlineJobs[1], deadlineKey(row, deadlineJobs[1]), row.promised_ship_by, row.acceptance_run]);
}

export function deadlineKey(row: Pick<OrderRow, "id" | "acceptance_run">, type: string) {
  return (row.acceptance_run ? row.acceptance_run + ":" : "") + type + ":" + row.id;
}
