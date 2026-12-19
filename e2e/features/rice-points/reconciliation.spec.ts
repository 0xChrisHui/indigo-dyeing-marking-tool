import { expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { AcceptanceFixture, fixedTime, later, moduleTest } from "../../support/acceptance";

const test = moduleTest("rice-points");

function create(request: APIRequestContext, orderId: string) {
  return request.post("/api/rice/intents", { data: { orderId, refundAcknowledged: true }, maxRedirects: 0 });
}

function returnToApp(request: APIRequestContext, location: string) {
  const id = new URL(location).pathname.split("/").at(-1) ?? "";
  return request.get("/rice/return?rice_order_id=" + encodeURIComponent(id));
}

test("a provider-pending intent stays payable after the local deadline and can settle", async ({ request, seed }) => {
  const fixture = await seed();
  await fixture.signIn(request, "buyer-a");
  const orderId = fixture.id("order");
  const first = await create(request, orderId);
  expect(first.status()).toBe(303);
  const location = first.headers().location ?? "";

  await fixture.control({ clock: later(31), fault: { adapter: "rice-points", mode: "pending" } });
  const retry = await create(request, orderId);
  expect(retry.status()).toBe(303);
  expect(retry.headers().location).toBe(location);
  expect(await fixture.state()).toMatchObject({ intents: [{ externalOrderId: orderId, status: "pending" }] });

  await fixture.control({ fault: { adapter: "rice-points", mode: "succeeded" } });
  expect((await returnToApp(request, location)).status()).toBe(200);
  expect(await fixture.state()).toMatchObject({
    orders: [{ state: "paid" }], intents: [{ status: "succeeded" }], orderEvents: [{ to: "paid" }],
  });
});

test("a lost create response can be replayed after provider expiry and reopened once", async ({ request, seed }) => {
  const fixture = await seed();
  await fixture.signIn(request, "buyer-a");
  const orderId = fixture.id("order");
  await fixture.control({ fault: { adapter: "rice-points", mode: "create-response-lost" } });
  expect((await create(request, orderId)).status()).toBe(502);
  expect(await fixture.state()).toMatchObject({ intents: [] });

  await fixture.control({ clock: later(31) });
  const responses = await Promise.all([create(request, orderId), create(request, orderId)]);
  for (const response of responses) expect(response.status()).toBe(303);
  expect(responses[0].headers().location).toBe(responses[1].headers().location);
  expect(await fixture.state()).toMatchObject({
    intents: [{ externalOrderId: orderId, status: "expired" }, { externalOrderId: orderId + "-2", status: "pending" }],
  });
});

test("a verified second payment records one refund signal and preserves its transaction", async ({ request, seed }) => {
  const fixture = await seed();
  await fixture.signIn(request, "buyer-a");
  const first = await create(request, fixture.id("order"));
  expect(first.status()).toBe(303);
  const location = first.headers().location ?? "";
  const checkoutAction = { checkoutAction: "stripe-paid", fault: { adapter: "rice-points", mode: "succeeded" } };
  await fixture.control(checkoutAction);

  const responses = await Promise.all([returnToApp(request, location), returnToApp(request, location)]);
  for (const response of responses) expect(response.status()).toBe(200);
  expect(await fixture.state()).toMatchObject({
    orders: [{ state: "paid", version: 2 }],
    intents: [{ status: "duplicate_payment" }],
    orderEvents: [{ to: "paid" }],
    manualRefunds: [{ transactionId: expect.stringMatching(/^transaction-/), reason: "duplicate_payment" }],
    refundSignals: [{ kind: "paid_unconfirmed" }],
  });
});

test("reconciliation recovers after the job runner exhausts all three attempts", async ({ request, seed }) => {
  const fixture = await seed();
  await fixture.signIn(request, "buyer-a");
  expect((await create(request, fixture.id("order"))).status()).toBe(303);

  const fault = { adapter: "rice-points", mode: "lookup-unavailable" };
  for (const minutes of [0, 1, 3]) {
    await fixture.control({ clock: later(minutes), fault, runJobs: "rice.reconcile" });
  }
  expect(await fixture.state()).toMatchObject({
    orders: [{ state: "pending_payment" }], reconcileJobs: [{ status: "failed", attempts: 3 }],
  });

  await fixture.control({ clock: later(8), fault: { ...fault, mode: "succeeded" }, runJobs: "rice.reconcile" });
  expect(await fixture.state()).toMatchObject({
    orders: [{ state: "paid" }], intents: [{ status: "succeeded" }], orderEvents: [{ to: "paid" }],
  });
});

test("a Rice payment after cancellation keeps its verified transaction for manual refund", async ({ request, seed }) => {
  const fixture = await seed();
  await fixture.signIn(request, "buyer-a");
  const first = await create(request, fixture.id("order"));
  expect(first.status()).toBe(303);
  const checkoutAction = { checkoutAction: "cancel", fault: { adapter: "rice-points", mode: "succeeded" } };
  await fixture.control(checkoutAction);

  const returned = await returnToApp(request, first.headers().location ?? "");
  expect(returned.status()).toBe(200);
  expect(await fixture.state()).toMatchObject({
    orders: [{ state: "cancelled", version: 2 }],
    intents: [{ status: "payment_after_cancellation" }],
    orderEvents: [{ to: "cancelled" }],
    manualRefunds: [{ transactionId: expect.stringMatching(/^transaction-/), reason: "payment_after_cancellation" }],
    refundSignals: [{ kind: "paid_unconfirmed" }],
  });
});

test("a synthetic cashier closes when its acceptance run expires", async ({ request, baseURL }) => {
  if (!baseURL) throw new Error("Test base URL is required.");
  const path = "/api/rice/acceptance";
  expect((await request.get("/rice/point-checkout/unknown")).status()).toBe(404);
  const runId = "e2e-" + randomUUID();
  const identity = { runId, owner: "fixture-" + randomUUID(), origin: new URL(baseURL).origin,
    expiresAt: new Date(Date.now() + 15_000).toISOString() };
  const response = await request.post(path, { data: { ...identity, clock: fixedTime, input: {} } });
  expect(response.status()).toBe(201);
  try {
    const fixture = new AcceptanceFixture(request, path, identity, await response.json());
    await fixture.signIn(request, "buyer-a");
    const first = await create(request, fixture.id("order"));
    expect(first.status()).toBe(303);
    const location = first.headers().location ?? "";
    expect((await request.get(location)).status()).toBe(200);
    await expect.poll(async () => (await request.get(location)).status(), { timeout: 20_000 }).toBe(404);
  } finally {
    const cleanup = await request.delete(path, { data: { ...identity, expiredOnly: false } });
    expect(cleanup.status()).toBe(204);
  }
});
