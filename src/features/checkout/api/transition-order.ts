import type { AdminOrderAction, Order, PaymentEvent } from "@/lib/contracts";

export type OrderTransition = { payment: PaymentEvent } | { adminAction: AdminOrderAction };

export async function transitionOrder(input: OrderTransition): Promise<{ ok: true; order: Order } | { ok: false; reason: string }> {
  return { ok: false, reason: "Transition unavailable for " + ("payment" in input ? "payment" : "admin action") };
}
