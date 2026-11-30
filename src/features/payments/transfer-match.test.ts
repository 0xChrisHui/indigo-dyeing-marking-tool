import { expect, it } from "vitest";
import { matchesQuotedTransfer } from "./transfer-match";

const quote = { amountAtomic: 500n, validFrom: 1_000, expiresAt: 2_000 };

it("links a real transfer only to an exact amount reserved when the transfer was mined", () => {
  expect(matchesQuotedTransfer(quote, { amountAtomic: 500n, blockTime: 1_500 })).toBe(true);
  expect(matchesQuotedTransfer(quote, { amountAtomic: 499n, blockTime: 1_500 })).toBe(false);
  expect(matchesQuotedTransfer(quote, { amountAtomic: 500n, blockTime: 999 })).toBe(false);
  expect(matchesQuotedTransfer(quote, { amountAtomic: 500n, blockTime: 2_001 })).toBe(false);
});
