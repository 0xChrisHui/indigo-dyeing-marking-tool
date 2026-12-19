import { expect, it } from "vitest";
import { quoteAmounts, rateMicros } from "./quote-rate";

it("rounds the base up and the fifty-cent tail limit down at microdollar precision", () => {
  expect(rateMicros(0.105)).toBe(105_000);
  expect(quoteAmounts(2500, 1_000_000n, 105_000n)).toEqual({ base: 238_095_239n, maxTail: 4_761_904n });
});
