import { expect } from "@playwright/test";
import { json, later, moduleTest } from "../../support/acceptance";

const test = moduleTest("payments");

for (const firstCheck of ["pending", "unreachable"] as const) {
  test(`Stripe reschedules a session reported as ${firstCheck}`, async ({ page, seed }) => {
    const fixture = await seed();
    await fixture.signIn(page.request, "buyer-a");
    await json(await page.request.post("/api/payments/stripe/intents", { data: { orderId: fixture.id("order") } }), 201);
    if (firstCheck === "unreachable") await fixture.control({ fault: { adapter: "stripe", mode: "unreachable" } });
    await fixture.control({ clock: later(30), runJobs: "payments.reconcile" });
    expect(await fixture.state()).toMatchObject({ orders: [{ state: "pending_payment" }], signals: [] });
    await fixture.control({ clock: later(60), runJobs: "payments.reconcile", fault: { adapter: "stripe", mode: "paid-without-webhook" } });
    expect(await fixture.state()).toMatchObject({
      orders: [{ state: "paid", version: 2 }], payments: [{ status: "succeeded" }], exceptions: [],
      orderEvents: [{ to: "paid" }],
    });
  });
}

test("Stripe reconciliation stops after the final scheduled lookup", async ({ page, seed }) => {
  const fixture = await seed();
  await fixture.signIn(page.request, "buyer-a");
  await json(await page.request.post("/api/payments/stripe/intents", { data: { orderId: fixture.id("order") } }), 201);
  for (const minute of [30, 60, 120, 360, 1450]) {
    await fixture.control({ clock: later(minute), runJobs: "payments.reconcile" });
  }
  await fixture.control({ clock: later(3000), runJobs: "payments.reconcile", fault: { adapter: "stripe", mode: "paid-without-webhook" } });
  expect(await fixture.state()).toMatchObject({ orders: [{ state: "pending_payment" }], payments: [{ status: "pending" }] });
});
