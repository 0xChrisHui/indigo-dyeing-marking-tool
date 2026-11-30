import { expect } from "@playwright/test";
import { json, moduleTest, open } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";

const test = moduleTest("payments");
const crypto = "/api/payments/crypto";

test("submitting a fixture transfer to a different order first leaves the transfer usable", async ({ page, seed }) => {
  const fixture = await seed({ orderCount: 2, cryptoTransactions: ["exact"] });
  await fixture.signIn(page.request, "buyer-a");
  const quote = async (order: string) => json<{ id: string }>(await page.request.post(crypto + "/quotes", { data: {
    orderId: fixture.id(order), chain: "sepolia", asset: "USDC", method: "wallet", useSender: true,
  } }), 201);
  const original = await quote("order");
  const wrong = await quote("order2");
  const submit = (quoteId: string) => page.request.post(crypto + "/submissions", { data: { quoteId, hash: fixture.id("exact") } });
  expect(await json(await submit(wrong.id), 422)).toMatchObject({ code: "unsupported_transaction" });
  expect(await fixture.state()).toMatchObject({
    orders: [{ state: "pending_payment" }, { state: "pending_payment" }], refunds: [], submissions: [],
  });
  expect((await submit(original.id)).status()).toBe(200);
  expect(await fixture.state()).toMatchObject({
    orders: [{ state: "paid" }, { state: "pending_payment" }],
    submissions: [{ orderId: fixture.id("order"), code: "accepted" }],
  });
});

test("an unassociated transfer stays in review without a buyer refund destination", async ({ page, seed }, info) => {
  const fixture = await seed({ cryptoTransactions: ["unmatched"] });
  await fixture.signIn(page.request, "buyer-a");
  const quote = await json<{ id: string }>(await page.request.post(crypto + "/quotes", { data: {
    orderId: fixture.id("order"), chain: "sepolia", asset: "USDC", method: "wallet", useSender: true,
  } }), 201);
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await page.request.post(crypto + "/submissions", { data: { quoteId: quote.id, hash: fixture.id("unmatched") } });
    expect(await json(response, 422)).toMatchObject({ code: "payment_requires_review" });
  }
  expect(await fixture.state()).toMatchObject({
    orders: [{ state: "pending_payment" }], refunds: [], submissions: [], unmatched: [{ hash: fixture.id("unmatched") }],
  });
  await fixture.signIn(page.request, "admin");
  const errors = pageErrors(page);
  await open(page, "/admin/payments");
  await expect(page.getByRole("heading", { name: "Unmatched transfers pending review" })).toBeVisible();
  await checkPage(page, info, errors);
});

test("a neighboring reserved amount does not authorize a buyer-selected refund address", async ({ page, seed }, info) => {
  const fixture = await seed({
    orderAmount: info.project.name === "mobile" ? 5119 : 3789, orderCount: 2, cryptoTransactions: ["unproven-overpay"],
  });
  await fixture.signIn(page.request, "buyer-a");
  const quote = async (order: string) => json<{ id: string; amountAtomic: string }>(await page.request.post(crypto + "/quotes", { data: {
    orderId: fixture.id(order), chain: "sepolia", asset: "USDC", method: "wallet", useSender: true,
  } }), 201);
  const original = await quote("order");
  const neighboring = await quote("order2");
  expect(BigInt(neighboring.amountAtomic)).toBe(BigInt(original.amountAtomic) + 1n);
  const hash = fixture.id("unproven-overpay");
  const submit = (quoteId: string) => page.request.post(crypto + "/submissions", { data: { quoteId, hash } });
  expect(await json(await submit(original.id), 422)).toMatchObject({ code: "unsupported_transaction" });
  const orderId = fixture.id("order2");
  expect((await page.request.post("/api/orders/" + orderId + "/cancel", { data: { expectedVersion: 1 } })).status()).toBe(200);
  expect(await json(await submit(neighboring.id), 422)).toMatchObject({ code: "payment_requires_review" });
  expect(await fixture.state()).toMatchObject({
    orders: [{ state: "pending_payment" }, { state: "cancelled" }], refunds: [], submissions: [], unmatched: [{ hash }],
  });
});
