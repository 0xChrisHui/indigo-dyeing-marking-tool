import "server-only";
import { withDatabase } from "@/lib/db/server";
import { regionKey } from "@/lib/contracts";
import { z } from "zod";
import { hashToken } from "./signing";
import { system } from "./store";

const validToken = `
  t.token_hash = $1 and t.order_id = o.id and t.consumed_at is null
  and t.expires_at > coalesce((f.detail->>'clock')::timestamptz, now())
  and (o.acceptance_run is null or r.expires_at > now())`;
const orderScope = `
  orders o left join order_events f on f.acceptance_run = o.acceptance_run and f.kind = 'fixture'
  left join acceptance_runs r on r.run_id = o.acceptance_run`;
const match = z.object({ id: z.uuid(), region: regionKey });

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
