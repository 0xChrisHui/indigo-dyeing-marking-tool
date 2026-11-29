import { notFound } from "next/navigation";
import { z } from "zod";
import { regionKey, orderStatus } from "@/lib/contracts";
import { checkoutCopy } from "@/features/checkout/copy";
import { OrderStatus } from "@/features/checkout/order-actions";
import { readBuyerOrder } from "@/features/checkout/orders";
import { available, currentSession } from "@/features/checkout/session";
import { buyerCanCancel } from "@/features/checkout/transitions";

export const metadata = { referrer: "no-referrer" as const };

export default async function OrderPage({ params }: { params: Promise<{ region: string; id: string }> }) {
  const parsed = z.object({ region: regionKey, id: z.uuid() }).safeParse(await params);
  if (!parsed.success) notFound();
  const { id, region } = parsed.data;
  const { t, locale } = await checkoutCopy(region);
  const order = available() ? await readBuyerOrder(id, await currentSession()) : null;
  if (!order || order.region !== region) return <h1>{t("notFound")}</h1>;

  return <>
    <h1>{t("orders")}</h1>
    <div className="card grid max-w-2xl gap-4 rounded-md">
      <p><bdi className="break-all">{order.id}</bdi></p>
      {order.isTest && <p>{t("testOrder")}</p>}
      <OrderStatus key={order.version} id={id} initialState={order.state} version={order.version}
        canCancel={buyerCanCancel(orderStatus.parse(order.state))} />
      <dl className="grid gap-2">
        {order.expectedShipAt && <div>
          <dt>{t("shipBy")}</dt>
          <dd><time dateTime={order.expectedShipAt}>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(order.expectedShipAt))}</time></dd>
        </div>}
        {order.carrier && <div><dt>{t("carrier")}</dt><dd dir="auto">{order.carrier}</dd></div>}
        {order.trackingNumber && <div><dt>{t("tracking")}</dt><dd><bdi className="break-all">{order.trackingNumber}</bdi></dd></div>}
        {order.refundBasisPoints !== undefined && order.refundBasisPoints > 0 && <div>
          <dt>{t("refund")}</dt>
          <dd><bdi>{new Intl.NumberFormat(locale, { style: "percent" }).format(order.refundBasisPoints / 10_000)}</bdi></dd>
        </div>}
      </dl>
      {region === "cn" && <p>{t("domesticDelivery")}</p>}
    </div>
  </>;
}
