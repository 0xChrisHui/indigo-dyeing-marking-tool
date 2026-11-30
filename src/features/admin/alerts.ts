import "server-only";
import { deriveRun } from "@/lib/acceptance/derive";
import { resolveAdapter } from "@/lib/adapters/resolver";
import { withDatabase } from "@/lib/db/server";
import { listOrderSignals } from "@/features/checkout";
import { orderRun, staffActor, type Staff } from "./access";
import { findFixture, system } from "./model";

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
  const signals = await listOrderSignals("paid_unconfirmed");
  let created = 0;
  for (const signal of signals) {
    if (now.getTime() - signal.since.getTime() <= 30 * 60_000) continue;
    const result = await withDatabase(system, (db) => db.query<{ id: string }>(`
      insert into notifications_outbox (kind, severity, order_id, summary, deduplication_key, created_at)
      select 'paid_unconfirmed', 'warning', id::text, 'Payment awaits confirmation', $3, $4
      from orders where id = $1 and acceptance_run is not distinct from $2::text
      on conflict (deduplication_key) do nothing returning id
    `, [signal.orderId, checkout, "paid_unconfirmed:" + signal.orderId, now]));
    if (!result.rowCount) continue;
    created++;
    if (!run && process.env.TARGET_KIND === "manual-test") {
      const adapter = await resolveAdapter("notify");
      if (adapter.mode === "sandbox") await adapter.implementation.send({
        kind: "paid_unconfirmed", severity: "warning", orderId: signal.orderId, summary: "Payment awaits confirmation",
      });
    }
  }
  return created;
}
