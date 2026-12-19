import type { Order } from "@/lib/contracts";

// The payments module serves /:region/pay?orderId=...; only an order that is still waiting for payment links there.
export function paymentHref(region: string, orderId: string, status: Order["status"]) {
  return status === "pending_payment" ? "/" + region + "/pay?orderId=" + encodeURIComponent(orderId) : null;
}
