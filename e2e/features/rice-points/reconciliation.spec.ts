import { expect, type APIRequestContext } from "@playwright/test";
import { later, moduleTest } from "../../support/acceptance";

const test = moduleTest("rice-points");

function create(request: APIRequestContext, orderId: string) {
  return request.post("/api/rice/intents", { data: { orderId, refundAcknowledged: true }, maxRedirects: 0 });
}

function returnToApp(request: APIRequestContext, location: string) {
  const id = new URL(location).pathname.split("/").at(-1) ?? "";
  return request.get("/rice/return?rice_order_id=" + encodeURIComponent(id));
}

test("a provider-pending intent stays payable after the local deadline and can settle", async ({ page, seed }) => {
  const fixture = await seed();
  await fixture.signIn(page.request, "buyer-a");
  const orderId = fixture.id("order");
  const first = await create(page.request, orderId);
  expect(first.status()).toBe(303);
  const location = first.headers().location ?? "";

  await fixture.control({ clock: later(31), fault: { adapter: "rice-points", mode: "pending" } });
  const retry = await create(page.request, orderId);
  expect(retry.status()).toBe(303);
  expect(retry.headers().location).toBe(location);
  expect(await fixture.state()).toMatchObject({ intents: [{ externalOrderId: orderId, status: "pending" }] });

  await fixture.control({ fault: { adapter: "rice-points", mode: "succeeded" } });
  expect((await returnToApp(page.request, location)).status()).toBe(200);
  expect(await fixture.state()).toMatchObject({
    orders: [{ state: "paid" }], intents: [{ status: "succeeded" }], orderEvents: [{ to: "paid" }],
  });
});

test("a lost create response can be replayed after provider expiry and reopened once", async ({ page, seed }) => {
  const fixture = await seed();
  await fixture.signIn(page.request, "buyer-a");
  const orderId = fixture.id("order");
  await fixture.control({ fault: { adapter: "rice-points", mode: "create-response-lost" } });
  expect((await create(page.request, orderId)).status()).toBe(502);
  expect(await fixture.state()).toMatchObject({ intents: [] });

  await fixture.control({ clock: later(31) });
  const responses = await Promise.all([create(page.request, orderId), create(page.request, orderId)]);
  for (const response of responses) expect(response.status()).toBe(303);
  expect(responses[0].headers().location).toBe(responses[1].headers().location);
  expect(await fixture.state()).toMatchObject({
    intents: [{ externalOrderId: orderId, status: "expired" }, { externalOrderId: orderId + "-2", status: "pending" }],
  });
});

test("a verified second payment records one refund signal and preserves its transaction", async ({ page, seed }) => {
  const fixture = await seed();
  await fixture.signIn(page.request, "buyer-a");
  const first = await create(page.request, fixture.id("order"));
  expect(first.status()).toBe(303);
  const location = first.headers().location ?? "";
  const checkoutAction = { checkoutAction: "stripe-paid", fault: { adapter: "rice-points", mode: "succeeded" } };
  await fixture.control(checkoutAction);

  const responses = await Promise.all([returnToApp(page.request, location), returnToApp(page.request, location)]);
  for (const response of responses) expect(response.status()).toBe(200);
  expect(await fixture.state()).toMatchObject({
    orders: [{ state: "paid", version: 2 }],
    intents: [{ status: "duplicate_payment" }],
    orderEvents: [{ to: "paid" }],
    manualRefunds: [{ transactionId: expect.stringMatching(/^transaction-/), reason: "duplicate_payment" }],
    refundSignals: [{ kind: "paid_unconfirmed" }],
  });
});
