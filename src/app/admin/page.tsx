import Link from "next/link";
import { requireStaff } from "@/features/admin/access";
import { alertsFor } from "@/features/admin/alerts";
import { invitationOrigin } from "@/features/admin/adapters/auth-semi/flow";
import { Workspace } from "@/features/admin/components/layout";
import { SemiInvitations } from "@/features/admin/components/semi-invitations";
import { listInvitations } from "@/features/admin/invitations";
import { AdminHomeBlocksSlot } from "@/features/foundation/slots";

export default async function AdminHome() {
  const staff = await requireStaff();
  const [alerts, invitations] = await Promise.all([
    alertsFor(staff),
    staff.role === "admin" && invitationOrigin(staff) ? listInvitations(staff) : null,
  ]);
  return <Workspace title="Administration">
    <AdminHomeBlocksSlot />
    <section aria-label="Order alerts" className="space-y-2">
      <h2 className="text-xl font-semibold">Order alerts</h2>
      {alerts.length === 0 ? <p>No overdue payment confirmations.</p> :
        <ul className="space-y-1">{alerts.map((orderId) => <li key={orderId} className="break-all">
          <Link href={"/admin/orders/" + orderId} className="underline">{orderId}</Link> · Payment awaits confirmation
        </li>)}</ul>}
    </section>
    {invitations && <SemiInvitations invitations={invitations} />}
  </Workspace>;
}
