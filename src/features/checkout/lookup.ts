import "server-only";
import { withDatabase } from "@/lib/db/server";
import { regionKey, type RegionKey } from "@/lib/contracts";
import { z } from "zod";
import type { CheckoutSession } from "./session";
import { hashToken, signedValue } from "./signing";
import { system } from "./store";

const validToken = `
  t.token_hash = $1 and t.order_id = o.id and t.consumed_at is null
  and t.expires_at > coalesce((f.detail->>'clock')::timestamptz, now())
  and (o.acceptance_run is null or r.expires_at > now())`;
const orderScope = `
  orders o left join order_events f on f.acceptance_run = o.acceptance_run and f.kind = 'fixture'
  left join acceptance_runs r on r.run_id = o.acceptance_run`;
const match = z.object({ id: z.uuid(), region: regionKey });

export function confirmationToken(orderId: string) {
  return signedValue("checkout.lookup", orderId);
}

export function confirmationLookupPath(region: RegionKey, orderId: string) {
  return "/" + region + "/orders/lookup?token=" + confirmationToken(orderId);
}

export async function buyerConfirmationLookup(region: RegionKey, id: string, session: CheckoutSession) {
  if (!session.owner) return null;
  const token = confirmationToken(id);
  const available = await withDatabase(system, async (db) => {
    const result = await db.query(`
      select 1 from order_tokens t, ${orderScope}
      where ${validToken} and o.id = $2 and o.region_key = $3 and o.owner_key = $4
        and o.acceptance_run is not distinct from $5::text
        and exists (
          select 1 from notifications_outbox
          where kind = 'order_confirmation' and order_id = $2::uuid::text
        )
    `, [hashToken(token), id, region, session.owner, session.run?.runId ?? null]);
    return Boolean(result.rowCount);
  });
  return available ? confirmationLookupPath(region, id) : null;
}

export function availableLookup(token: string) {
  return withDatabase(system, async (db) => {
    const { rows } = await db.query(`
      select o.id, o.region_key as region from order_tokens t, ${orderScope} where ${validToken}
    `, [hashToken(token)]);
    return rows[0] ? match.parse(rows[0]) : null;
  });
}

export function redeemLookup(token: string) {
  return withDatabase(system, async (db) => {
    const { rows } = await db.query(`
      update order_tokens t set consumed_at = coalesce((f.detail->>'clock')::timestamptz, now())
      from ${orderScope} where ${validToken}
      returning o.id, o.region_key as region
    `, [hashToken(token)]);
    return rows[0] ? match.parse(rows[0]) : null;
  });
}
