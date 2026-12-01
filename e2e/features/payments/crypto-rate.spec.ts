import { expect } from "@playwright/test";
import { json, moduleTest } from "../../support/acceptance";

const test = moduleTest("payments");

test("USDC quotes preserve fractional cents and round the base amount up", async ({ page, seed }) => {
  const fixture = await seed({ orderAmount: 2500, usdcUsdRate: 0.105 });
  await fixture.signIn(page.request, "buyer-a");
  const quote = await json<{ amountAtomic: string; tailAtomic: string }>(await page.request.post("/api/payments/crypto/quotes", {
    data: { orderId: fixture.id("order"), chain: "sepolia", asset: "USDC", method: "wallet", useSender: true },
  }), 201);
  expect(BigInt(quote.amountAtomic) - BigInt(quote.tailAtomic)).toBe(238_095_239n);
});
