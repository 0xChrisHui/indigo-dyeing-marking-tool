import Link from "next/link";
import { requireStaff } from "@/features/admin/access";
import { alertsFor } from "@/features/admin/alerts";
import { Workspace } from "@/features/admin/components/layout";
import { AdminHomeBlocksSlot } from "@/features/foundation/slots";

export default async function AdminHome() {
  const alerts = await alertsFor(await requireStaff());
  return <Workspace title="Administration">
    <AdminHomeBlocksSlot />
    <section aria-label="Order alerts" className="space-y-2">
      <h2 className="text-xl font-semibold">Order alerts</h2>
      {alerts.length === 0 ? <p>No overdue payment confirmations.</p> :
        <ul className="space-y-1">{alerts.map((orderId) => <li key={orderId} className="break-all">
          <Link href={"/admin/orders/" + orderId} className="underline">{orderId}</Link> · Payment awaits confirmation
        </li>)}</ul>}
    </section>
  </Workspace>;
}
