import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { previewSnapshot, regionKey, type Order, type PreviewSnapshot } from "@/lib/contracts";
import { withDatabase } from "@/lib/db/server";
import { getRegionContext } from "@/lib/regions";
import { z } from "zod";
import { snapshotForOwner } from "@/features/customize/previews";
import { lockFixture, readFixture } from "./fixture-config";
import { hongKong, mainland, type OrderInput, type Quote, type QuoteInput } from "./input";
import { itemPrice } from "./prices";
import { confirmationToken } from "./lookup";
import { readQuote, shippingQuote } from "./shipping";
import { audit, buyerOrder, contractOrder, day, mockEmail, orderRow, system, type OrderRow } from "./store";
import { hashToken } from "./signing";
import { hasOrderAccess, type CheckoutSession } from "./session";

export function fixturePreview(id: string, clock: Date) {
  return previewSnapshot.parse({
    previewId: id, imageRoute: "/fixtures/content-library/rings-sample.jpg",
    source: "sample", seed: 0, disclaimerVersion: "illustration-v1", createdAt: clock.toISOString(),
  });
}

type DraftOrder = {
  cartId: string; owner: string; run?: string; email: string; quote: Quote; preview: PreviewSnapshot;
  address?: object; size: string; quantity: number; price: { usd: number; cny: number }; now: Date;
  seed?: { id: string; isTest: boolean; status: string };
};

export async function insertOrder(db: PoolClient, draft: DraftOrder) {
  const { quote, price, quantity, now, seed } = draft;
  const category = quote.items[0]?.category;
  if (!category) throw new Error("Order has no priced item.");
  const context = getRegionContext(quote.region);
  const paidAt = seed && !["pending_payment", "cancelled"].includes(seed.status) ? now : null;
  const id = seed?.id ?? randomUUID();
  const usd = price.usd * quantity + (quote.currency === "USD" ? quote.total : Math.round(quote.total / quote.fx));
  const cny = quote.currency === "CNY" ? price.cny * quantity + quote.total : null;
  const { rows } = await db.query(`
    insert into orders (
      id, owner_key, cart_id, acceptance_run, region_key, buyer_email, preview_id, preview_snapshot, confirmations,
      shipping, base_usd_cents, base_cny_cents, display_currency, fx, cn_destination, address, created_at,
      status, is_test, paid_at, promised_ship_by
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,'[true,true,true]'::jsonb,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
    returning *
  `, [id, draft.owner, draft.cartId, draft.run ?? null, quote.region, draft.email, draft.preview.previewId,
    draft.preview, quote, usd, cny, context.displayCurrency, quote.region === "cn" ? quote.fx : context.fx,
    quote.cnDestination ?? null, draft.address ?? null, now, seed?.status ?? "pending_payment", seed?.isTest ?? false,
    paidAt, paidAt ? new Date(paidAt.getTime() + 8 * day) : null]);
  const row = orderRow.parse(rows[0]);
  await db.query(`
    insert into order_items (order_id, line_number, category, size, quantity, unit_usd_cents, unit_cny_cents)
    values ($1,1,$2,$3,$4,$5,$6)
  `, [id, category, draft.size, quantity, price.usd, cny === null ? null : price.cny]);
  if (!seed) {
    await db.query("insert into order_tokens (order_id, token_hash, expires_at) values ($1,$2,$3)",
      [id, hashToken(confirmationToken(id)), new Date(now.getTime() + day)]);
    await mockEmail(db, id, "order_confirmation", now);
    await audit(db, "order_created", id, now);
  }
  return row;
}

const cartScope = "owner_key = $1 and cart_id = $2 and acceptance_run is not distinct from $3";
const cartOrder = z.object({ id: z.uuid(), region: regionKey });

export function findCartOrder(session: CheckoutSession & { owner: string }, cartId: string) {
  return withDatabase({ kind: "guest", id: session.owner }, async (db) => {
    const { rows } = await db.query(`select id, region_key as region from orders where ${cartScope}`,
      [session.owner, cartId, session.run?.runId ?? null]);
    return rows[0] ? cartOrder.parse(rows[0]) : null;
  });
}

export async function placeOrder(session: CheckoutSession & { owner: string }, input: OrderInput) {
  const shippingInput: QuoteInput = {
    region: input.region, country: input.country, cnDestination: input.cnDestination, category: input.product, quantity: input.quantity,
  };
  const owner = session.owner;
  const run = session.run?.runId;
  const actualPreview = session.run ? null : await snapshotForOwner(owner, input.previewId);

  return withDatabase(system, async (db) => {
    if (run) await lockFixture(db, run);
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["checkout:cart:" + owner + ":" + input.cartId]);
    const existing = await db.query(`select * from orders where ${cartScope}`,
      [owner, input.cartId, run ?? null]);
    if (existing.rows[0]) return { order: buyerOrder(orderRow.parse(existing.rows[0])), status: 200 } as const;
    const fixture = await readFixture(db, run);
    if (run && !fixture) return { code: "preview_unavailable" } as const;
    const now = fixture ? new Date(fixture.clock) : new Date();
    const locked = input.quoteToken ? readQuote(input.quoteToken, shippingInput, now, run) : null;
    if ((input.quoteToken && !locked) || (locked?.item && locked.item.size !== input.size)) {
      return { code: "quote_invalid_or_expired" } as const;
    }
    if (!locked?.item && !fixture) return { code: "quote_item_required" } as const;
    // Signed acceptance fixtures also exercise the original shipping-only API.
    const quote = locked?.quote ?? await shippingQuote(db, shippingInput, now, fixture?.usRateCentsPerKg);
    if (!quote) return { code: "destination_unsupported" } as const;

    let address: object | undefined;
    if (quote.cnDestination) {
      const validated = (quote.cnDestination === "mainland" ? mainland : hongKong).safeParse(input.address);
      if (!validated.success) return { code: "invalid_address" } as const;
      address = validated.data;
    }
    const preview = fixture && owner === session.run?.owner && input.previewId === fixture.preview
      ? fixturePreview(fixture.preview, now) : actualPreview;
    if (!preview || (quote.region === "cn" && preview.source !== "sample")) return { code: "preview_unavailable" } as const;
    const price = locked?.item ?? await itemPrice(db, input, quote.fx);
    if (!price) return { code: "price_unavailable" } as const;
    const order = await insertOrder(db, {
      cartId: input.cartId, owner, run, email: input.email,
      quote, preview, address, size: input.size, quantity: input.quantity, price, now,
    });
    return { order: buyerOrder(order), status: 201 } as const;
  });
}

async function withBuyerOrder<T>(id: string, session: CheckoutSession, read: (db: PoolClient, row: OrderRow) => T | Promise<T>): Promise<T | null> {
  const redeemed = await hasOrderAccess(id);
  if (!redeemed && !session.owner) return null;
  return withDatabase(redeemed ? system : { kind: "guest", id: session.owner }, async (db) => {
    const { rows } = await db.query(`
      select o.*, c.refund_basis_points from orders o left join cancellations c on c.order_id = o.id
      where o.id = $1 and ($2 or (o.owner_key = $3 and o.acceptance_run is not distinct from $4))
    `, [id, redeemed, session.owner ?? null, session.run?.runId ?? null]);
    return rows[0] ? read(db, orderRow.parse(rows[0])) : null;
  });
}

export function readBuyerOrder(id: string, session: CheckoutSession) {
  return withBuyerOrder(id, session, (_db, row) => buyerOrder(row));
}

/** Trusted totals for the payment entry point, scoped to the current buyer or redeemed session. */
export function orderForPayment(id: string, session: CheckoutSession): Promise<Order | null> {
  return withBuyerOrder(id, session, contractOrder);
}
