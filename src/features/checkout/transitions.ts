import type { Order } from "@/lib/contracts";

type Status = Order["status"];
export const orderTransitions: Readonly<Record<Status, readonly Status[]>> = {
  pending_payment: ["paid", "cancelled"],
  paid: ["maker_review", "cancelled", "disputed"],
  maker_review: ["in_production", "cancelled", "disputed"],
  in_production: ["shipped", "cancelled", "disputed"],
  shipped: ["completed", "disputed"],
  completed: ["disputed"],
  cancelled: ["refunded"],
  refunded: [],
  disputed: ["refunded"],
};

// A Rice payment is checked against the amount its intent locked when it was created (the caller passes it), so a later
// change of the DEMO setting cannot strand a payment that was made for the old amount. Without a locked amount the current
// setting applies. Either way the amount must be a positive integer.
export function riceAmountMatches(paidAmount: number, lockedAmount: number | undefined, currentSetting: number) {
  const expected = lockedAmount ?? currentSetting;
  return Number.isInteger(expected) && expected > 0 && paidAmount === expected;
}

export function rejectionFor(from: Status, to: Status, isTest: boolean) {
  if (isTest && to === "in_production") return "test_order";
  if (!orderTransitions[from].includes(to)) return "invalid_transition";
  return null;
}

export function refundBasisPoints(paidAt: Date | null, now: Date) {
  if (!paidAt) return 0;
  return now.getTime() - paidAt.getTime() <= 60 * 60_000 ? 10_000 : 8000;
}

export function buyerCanCancel(status: Status) {
  return orderTransitions[status].includes("cancelled");
}
