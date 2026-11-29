import { describe, expect, test } from "vitest";
import { getRegionContext } from "@/lib/regions";
import { calculatePrices } from "./prices";

describe("storefront prices", () => {
  const rows = [
    { size: "small", usd_cents: 4500, cny_cents: null },
    { size: "large", usd_cents: 7500, cny_cents: 29900 },
    { size: "standard", usd_cents: 3800, cny_cents: 0 },
  ];

  test("rounds a missing CN price to whole yuan and honors explicitly configured cents", () => {
    expect(calculatePrices(rows, getRegionContext("cn"))).toEqual({
      currency: "CNY",
      fx: 6.7,
      tiers: [
        { size: "small", usdCents: 4500, amount: 30200, source: "fx" },
        { size: "large", usdCents: 7500, amount: 29900, source: "configured" },
        { size: "standard", usdCents: 3800, amount: 0, source: "configured" },
      ],
    });
  });

  test("uses US cents outside CN without applying configured yuan prices", () => {
    expect(calculatePrices(rows, getRegionContext("us"))).toMatchObject({
      currency: "USD",
      tiers: [{ amount: 4500, source: "base" }, { amount: 7500, source: "base" }, { amount: 3800, source: "base" }],
    });
  });
});
