import "server-only";
import { z } from "zod";
import { deriveRun } from "@/lib/acceptance/derive";
import { resolveAdapter } from "@/lib/adapters/resolver";
import { withDatabase } from "@/lib/db/server";
import { listOrderSignals } from "@/features/checkout";
import { orderRun, staffActor, type Staff } from "./access";
import { findFixture, system } from "./model";

const deliveryKey = "admin-alert-telegram:";
const summary = "Payment awaits confirmation";

export async function deliverAlert(key: string) {
  const orderId = key.startsWith(deliveryKey) ? z.uuid().safeParse(key.slice(deliveryKey.length)).data : undefined;
  if (!orderId) throw new Error("Invalid alert identifier.");
  const { mode, implementation } = await resolveAdapter("notify");
  if (mode !== "sandbox") throw new Error("Notification sandbox unavailable.");
  await implementation.send({ kind: "paid_unconfirmed", severity: "warning", orderId, summary });
}

export async function alertsFor(staff: Staff) {
  const signals = await listOrderSignals("paid_unconfirmed");
  const threshold = (staff.fixture?.clock.getTime() ?? Date.now()) - 30 * 60_000;
  const ids = signals.filter(({ since }) => since.getTime() < threshold).map(({ orderId }) => orderId);
  if (!ids.length) return [];
  const result = await withDatabase(staffActor(staff), (db) => db.query<{ id: string }>(`
    select id from orders where id = any($1::uuid[]) and acceptance_run is not distinct from $2::text
  `, [ids, orderRun(staff.fixture)]));
  return result.rows.map(({ id }) => id);
}

export async function scanAlerts(now: Date, run?: string) {
  const fixture = run ? await findFixture(run) : null;
  if (run && !fixture) return 0;
  const checkout = fixture ? deriveRun({ runId: fixture.run_id, owner: fixture.owner_key }, "checkout").runId : null;
  const schedule = !run && process.env.TARGET_KIND === "manual-test" && (await resolveAdapter("notify")).mode === "sandbox";
  const signals = await listOrderSignals("paid_unconfirmed");
  let created = 0;
  for (const signal of signals) {
    if (now.getTime() - signal.since.getTime() <= 30 * 60_000) continue;
    const key = "paid_unconfirmed:" + signal.orderId;
    created += await withDatabase(system, async (db) => {
      const result = await db.query(`
        insert into notifications_outbox (kind, severity, order_id, summary, deduplication_key, created_at)
        select 'paid_unconfirmed', 'warning', id::text, $5, $3, $4
        from orders where id = $1 and acceptance_run is not distinct from $2::text
        on conflict (deduplication_key) do nothing returning id
      `, [signal.orderId, checkout, key, now, summary]);
      if (schedule) await db.query(`
        insert into tasks (task_type, idempotency_key, run_after)
        select 'alerts.deliver', $2, $3 from notifications_outbox
        where deduplication_key = $1
        on conflict (idempotency_key) do nothing
      `, [key, deliveryKey + signal.orderId, now]);
      return result.rowCount ?? 0;
    });
  }
  return created;
}
