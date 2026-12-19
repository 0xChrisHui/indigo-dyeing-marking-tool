import Image from "next/image";
import { notFound } from "next/navigation";
import { requireStaff } from "@/features/admin/access";
import { ShipForm } from "@/features/admin/components/actions";
import { Workspace } from "@/features/admin/components/layout";
import { orderDetail } from "@/features/admin/orders";

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const order = await orderDetail(await requireStaff(), (await params).id);
  if (!order) notFound();
  return <Workspace title="Order">
    <p className="break-all font-mono text-sm">{order.id}</p>
    <div className="grid gap-6 md:grid-cols-2">
      <Image unoptimized loading="eager" src={order.mediaRoute} alt="Order preview" width={480} height={480}
        className="h-auto max-w-full rounded-md object-contain" />
      <div className="space-y-4">
        <p>{order.product} · {order.size} · {order.state}</p>
        <p>{new Intl.NumberFormat("en", { style: "currency", currency: order.payment.currency }).format(order.payment.amount / 100)}</p>
        {order.address && <address className="break-words not-italic">
          {order.address.recipient}<br />{order.address.phone}<br />
          {[order.address.province, order.address.city, order.address.area, order.address.district, order.address.address].filter(Boolean).join(", ")}
        </address>}
        {order.isTest && <p>Test order: will not ship</p>}
        {order.carrier && <p>{order.carrier} · {order.trackingNumber}</p>}
        {order.state === "in_production" && !order.isTest && <ShipForm id={order.id} version={order.version} />}
      </div>
    </div>
    <section aria-label="Order history" className="space-y-2">
      <h2 className="text-xl font-semibold">Order history</h2>
      {order.history.map((entry, index) => <p key={index} className="break-words text-sm">
        {String(entry.actor ?? "")} · {new Date(entry.at).toISOString()} · {String(entry.from_state)} → {String(entry.to_state)}
      </p>)}
      {order.history.length === 0 && <p>No state changes recorded.</p>}
    </section>
  </Workspace>;
}
