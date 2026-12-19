import { expect } from "@playwright/test";
import { json, later, moduleTest } from "../../support/acceptance";

const test = moduleTest("payments");

for (const next of ["card", "crypto"] as const) {
  test(`an expired Stripe session stays in the ledger when the buyer chooses ${next}`, async ({ page, seed }) => {
    const fixture = await seed({ cryptoTransactions: ["exact"] });
    const orderId = fixture.id("order");
    await fixture.signIn(page.request, "buyer-a");
    const card = () => page.request.post("/api/payments/stripe/intents", { data: { orderId } });
    const first = await json<{ attemptId: string }>(await card(), 201);
    if (next === "card") {
      await fixture.control({ clock: later(30), runJobs: "payments.reconcile", fault: { adapter: "stripe", mode: "expired" } });
    } else {
      // No expiry event or successful scheduled lookup was delivered.
      await fixture.control({ clock: later(1500), fault: { adapter: "stripe", mode: "expired" } });
    }
    if (next === "card") {
      const second = await json<{ attemptId: string }>(await card(), 201);
      expect(second.attemptId).not.toBe(first.attemptId);
      expect(await json(await card(), 201)).toEqual(second);
    } else {
      const quote = await json<{ id: string }>(await page.request.post("/api/payments/crypto/quotes", { data: {
        orderId, chain: "sepolia", asset: "USDC", method: "wallet", useSender: true,
      } }), 201);
      expect((await card()).status()).toBe(409);
      expect((await page.request.post("/api/payments/crypto/submissions", {
        data: { quoteId: quote.id, hash: fixture.id("exact") },
      })).status()).toBe(200);
    }
    expect(await fixture.state()).toMatchObject({
      archived: [{ attemptId: first.attemptId, status: "expired" }],
      payments: [{ status: next === "card" ? "pending" : "succeeded" }],
    });
  });
}
