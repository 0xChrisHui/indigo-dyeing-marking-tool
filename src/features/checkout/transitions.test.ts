import { describe, expect, it } from "vitest";
import { orderStatus, type Order } from "@/lib/contracts";
import { buyerCanCancel, refundBasisPoints, rejectionFor } from "./transitions";

type Status = Order["status"];
const allowed: Record<Status, Status[]> = {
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

describe("checkout order transitions", () => {
  for (const from of orderStatus.options) {
    it("checks each destination from " + from, () => {
      for (const to of orderStatus.options) {
        const result = allowed[from].includes(to) ? null : "invalid_transition";
        expect(rejectionFor(from, to, false)).toBe(result);
        expect(rejectionFor(from, to, true)).toBe(to === "in_production" ? "test_order" : result);
      }
      expect(buyerCanCancel(from)).toBe(allowed[from].includes("cancelled"));
    });
  }

  it("uses the payment time for cancellation calculations", () => {
    const paid = new Date("2026-01-05T00:00:00.000Z");
    expect(refundBasisPoints(null, paid)).toBe(0);
    expect(refundBasisPoints(paid, new Date("2026-01-05T01:00:00.000Z"))).toBe(10_000);
    expect(refundBasisPoints(paid, new Date("2026-01-05T01:00:00.001Z"))).toBe(8000);
  });
});
