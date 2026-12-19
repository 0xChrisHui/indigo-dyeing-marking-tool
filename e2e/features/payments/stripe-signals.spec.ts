import { createHmac, randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { json, later, moduleTest } from "../../support/acceptance";

const test = moduleTest("payments");

for (const source of ["webhook", "reconciliation", "archived webhook"] as const) {
  test(`a verified second Stripe payment from ${source} opens one manual refund review`, async ({ page, request, seed }) => {
    const signingValue = randomUUID();
    const fixture = await seed({ stripeSigningValue: signingValue });
    const orderId = fixture.id("order");
    await fixture.signIn(page.request, "buyer-a");
    const card = () => page.request.post("/api/payments/stripe/intents", { data: { orderId } });
    const { attemptId } = await json<{ attemptId: string }>(await card(), 201);
    if (source === "archived webhook") {
      await fixture.control({ clock: later(30), runJobs: "payments.reconcile", fault: { adapter: "stripe", mode: "expired" } });
      await json(await card(), 201);
    }
    await fixture.control({ clock: later(31), fault: { adapter: "competing-payment", mode: "confirmed" } });

    if (source === "reconciliation") {
      await fixture.control({ fault: { adapter: "stripe", mode: "paid-without-webhook" }, runJobs: "payments.reconcile" });
    } else {
      for (const eventId of [randomUUID(), randomUUID()]) {
        const data = JSON.stringify({
          id: eventId, type: "checkout.session.completed",
          data: { object: { id: attemptId, client_reference_id: orderId, amount_total: 2500, currency: "usd", payment_status: "paid" } },
        });
        const timestamp = Date.parse(later(31)) / 1000;
        const digest = createHmac("sha256", signingValue).update(timestamp + "." + data).digest("hex");
        const response = await request.post("/api/webhooks/stripe", {
          headers: { ...fixture.headers, "Content-Type": "application/json", "Stripe-Signature": "t=" + timestamp + ",v1=" + digest },
          data,
        });
        expect(response.status()).toBe(200);
      }
    }

    expect(await fixture.state()).toMatchObject({
      orders: [{ state: "paid", version: 2 }], orderEvents: [{ to: "paid" }],
      signals: [{ orderId, kind: "paid_unconfirmed", since: later(31) }],
      stripeRefundReviews: [{ attemptId, code: "stripe_manual_refund_required" }],
    });
  });
}
