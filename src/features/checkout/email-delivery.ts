import "server-only";
import { withDatabase } from "@/lib/db/server";
import { system } from "./store";

const attempted = "order_confirmation_email_attempted";
const accepted = "order_confirmation_email_accepted";

export function reserveConfirmationDelivery(orderId: string, dailyLimit: number) {
  return withDatabase(system, async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["checkout:email:budget"]);
    // The attempted event commits before the call. An attempted order is never automatically resent.
    const result = await db.query(`
      insert into order_events (order_id, kind, at)
      select id, $2, statement_timestamp() from orders
      where id = $1 and acceptance_run is null
        and not exists (select 1 from order_events where order_id = $1 and kind = $2)
        and (select count(*) from order_events
          where kind = $2 and at >= date_trunc('day', statement_timestamp(), 'UTC')) < $3
    `, [orderId, attempted, dailyLimit]);
    return result.rowCount === 1;
  });
}

export async function recordAcceptedDelivery(orderId: string) {
  await withDatabase(system, (db) => db.query(
    "insert into order_events (order_id, kind, at) values ($1, $2, statement_timestamp())", [orderId, accepted],
  ));
}
