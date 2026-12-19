import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { orderStatus, previewSnapshot } from "@/lib/contracts";
import { withDatabase } from "@/lib/db/server";
import { transitionOrder } from "@/features/checkout";
import { previewMedia } from "@/features/customize/previews";
import { imageHeaders } from "@/features/customize/store";
import { orderRun, staffActor, type Staff } from "./access";
import { system } from "./model";

const addressRow = z.object({ recipient: z.string(), phone: z.string(), detail: z.string(),
  province: z.string().optional(), city: z.string().optional(), area: z.string().optional(), district: z.string().optional(),
});
const orderRow = z.object({
  id: z.uuid(), status: orderStatus, version: z.int().positive(), is_test: z.boolean(),
  region_key: z.string(), address: addressRow.nullable(), base_usd_cents: z.int().nonnegative(),
  base_cny_cents: z.int().nonnegative().nullable(), category: z.string(), size: z.string(),
  carrier: z.string().nullable(), tracking_number: z.string().nullable(),
  preview_snapshot: previewSnapshot, promised_ship_by: z.date().nullable(),
});
const shipmentInput = z.strictObject({
  expectedVersion: z.int().positive(), carrier: z.string().trim().min(1).max(80),
  trackingNumber: z.string().trim().regex(/^[A-Za-z0-9-]{1,80}$/),
});
export { shipmentInput };
const sample = "/fixtures/content-library/rings-sample.jpg";

function present(row: z.infer<typeof orderRow>) {
  const address = row.address;
  return {
    id: row.id, state: row.status, version: row.version, isTest: row.is_test,
    product: row.category, size: row.size, address: address ? {
      recipient: address.recipient, phone: address.phone, address: address.detail,
      province: address.province, city: address.city, area: address.area, district: address.district,
    } : null,
    payment: row.base_cny_cents === null ? { amount: row.base_usd_cents, currency: "USD" } :
      { amount: row.base_cny_cents, currency: "CNY" },
    expectedShipAt: row.promised_ship_by?.toISOString() ?? null,
    carrier: row.carrier, trackingNumber: row.tracking_number,
    previewId: row.preview_snapshot.previewId, previewRoute: row.preview_snapshot.imageRoute,
    mediaRoute: "/api/admin/orders/" + row.id + "/media",
  };
}

const selectOrder = `
  select o.*, i.category, i.size
  from orders o join order_items i on i.order_id = o.id and i.line_number = 1
  where o.acceptance_run is not distinct from $1::text
`;

export async function orderList(staff: Staff, onlyTest = false) {
  return withDatabase(staffActor(staff), async (db) => {
    const { rows } = await db.query(selectOrder + `
      and (not $2::boolean or o.is_test)
      order by array_position($3::uuid[], o.id), o.created_at desc, o.id
      limit 100
    `, [orderRun(staff.fixture), onlyTest, staff.fixture?.order_ids ?? []]);
    return orderRow.array().parse(rows).map(present);
  });
}

export async function orderDetail(staff: Staff, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  return withDatabase(staffActor(staff), async (db) => {
    const { rows } = await db.query(selectOrder + " and o.id = $2", [orderRun(staff.fixture), id]);
    if (!rows[0]) return null;
    const result = present(orderRow.parse(rows[0]));
    const history = await db.query(`
      select actor_id as actor, at, from_state, to_state from order_events
      where order_id = $1 and kind = 'order_transitioned' order by at, id
    `, [id]);
    return { ...result, history: history.rows };
  });
}

export async function readMedia(staff: Staff, orderId: string) {
  const order = await orderDetail(staff, orderId);
  if (!order) return null;
  if (staff.fixture && order.previewRoute === sample) {
    const bytes = await readFile(join(process.cwd(), "public", "fixtures", "content-library", "rings-sample.jpg"));
    return new Response(new Uint8Array(bytes), { headers: { ...imageHeaders, "Content-Type": "image/jpeg" } });
  }
  // Customize limits preview ownership lookup to system and the buyer. This query joins the already authorized order.
  const owner = await withDatabase(system, async (db) => {
    const { rows } = await db.query<{ owner_key: string }>(`
      select p.owner_key from previews p join orders o on o.preview_id = p.id
      where o.id = $1 and o.acceptance_run is not distinct from $2::text and p.ready_at is not null
    `, [orderId, orderRun(staff.fixture)]);
    return rows[0]?.owner_key;
  });
  return owner ? previewMedia(owner, order.previewId) : null;
}

export async function shipOrder(staff: Staff, id: string, input: z.infer<typeof shipmentInput>) {
  if (!z.uuid().safeParse(id).success) return { ok: false, reason: "not_found" } as const;
  const run = orderRun(staff.fixture);
  return withDatabase(system, async (db) => {
    const { rows } = await db.query<{ is_test: boolean }>(
      "select is_test from orders where id = $1 and acceptance_run is not distinct from $2::text for update", [id, run]);
    if (!rows[0]) return { ok: false, reason: "not_found" } as const;
    if (rows[0].is_test) return { ok: false, reason: "test_order" } as const;
    return transitionOrder({
      adminAction: { orderId: id, actorId: staff.id, action: "shipped", expectedVersion: input.expectedVersion },
      shipment: { carrier: input.carrier, trackingNumber: input.trackingNumber },
      ...(run ? { fixtureRun: run } : {}),
    }, db);
  });
}
