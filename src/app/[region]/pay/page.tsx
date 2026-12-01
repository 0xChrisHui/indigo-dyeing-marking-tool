import { notFound } from "next/navigation";
import { regionKey } from "@/lib/contracts";
import { loadQuote } from "@/features/payments/crypto";
import { orderPrice, presentQuote, uuid } from "@/features/payments/model";
import { PaymentMethodsSlot } from "@/features/payments/slots";
import { RiceMethod } from "@/features/rice-points";
import { buyerOrder } from "@/features/payments/store";

export const metadata = { referrer: "no-referrer" as const };

export default async function PaymentPage({ params, searchParams }: {
  params: Promise<{ region: string }>;
  searchParams: Promise<{ orderId?: string | string[]; quoteId?: string | string[] }>;
}) {
  const region = regionKey.safeParse((await params).region).data;
  if (!region) notFound();
  const { orderId, quoteId } = await searchParams;
  const order = await buyerOrder(orderId);
  if (!order || !(order.shipping.region === region || (region === "global" && order.shipping.region !== "cn"))) {
    // No order for this region: still offer the Rice option (it renders nothing outside /cn).
    return <PaymentMethodsSlot extension={<RiceMethod region={region} />} />;
  }
  const id = uuid.safeParse(quoteId).data;
  const selected = id ? await loadQuote(id) : null;
  const initialQuote = selected?.quote.order_id === order.orderId
    ? presentQuote(selected.quote, selected.config ? new Date(selected.config.clock) : new Date()) : undefined;
  const price = orderPrice(order);
  const total = new Intl.NumberFormat("en", { style: "currency", currency: price.currency, currencyDisplay: "code" }).format(price.amount / 100);
  return <PaymentMethodsSlot orderId={order.status === "pending_payment" ? order.orderId : undefined}
    total={order.status === "pending_payment" ? total : undefined} initialQuote={initialQuote}
    paid={order.status === "paid"} isTest={order.isTest}
    extension={order.status === "pending_payment" ? <RiceMethod region={region} orderId={order.orderId} /> : undefined} />;
}
