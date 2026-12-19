import { describe, expect, it } from "vitest";
import { orderStatus, type Order } from "@/lib/contracts";
import { buyerCanCancel, refundBasisPoints, rejectionFor, riceAmountMatches } from "./transitions";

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

describe("riceAmountMatches", () => {
  it("checks a payment against the amount its intent locked, even after the setting changed", () => {
    // The intent locked 10 points, the DEMO setting was changed to 11 before the verified payment of 10 arrived.
    expect(riceAmountMatches(10, 10, 11)).toBe(true);
    expect(riceAmountMatches(11, 10, 11)).toBe(false);
    // A new intent created after the change locks 11.
    expect(riceAmountMatches(11, 11, 11)).toBe(true);
    expect(riceAmountMatches(10, 11, 11)).toBe(false);
  });

  it("uses the current setting when no locked amount is given", () => {
    expect(riceAmountMatches(10, undefined, 10)).toBe(true);
    expect(riceAmountMatches(10, undefined, 11)).toBe(false);
  });

  it("refuses an amount that is not a positive integer", () => {
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(riceAmountMatches(bad, bad, 10), String(bad)).toBe(false);
    }
    expect(riceAmountMatches(10, 0, 10)).toBe(false);
    expect(riceAmountMatches(10, 10.5, 10)).toBe(false);
  });
});
