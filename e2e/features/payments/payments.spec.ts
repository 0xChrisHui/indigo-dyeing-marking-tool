import { expect } from "@playwright/test";
import { json, moduleTest, open } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";

const test = moduleTest("payments");

test("concurrent card retries reuse the server-priced attempt and remain buyer-scoped", async ({ page, seed }) => {
  const fixture = await seed({ orderAmount: 3200 });
  await fixture.signIn(page.request, "buyer-a");
  const path = "/api/payments/stripe/intents";
  const data = { orderId: fixture.id("order"), amount: 1, currency: "CNY" };
  const responses = await Promise.all([page.request.post(path, { data }), page.request.post(path, { data })]);
  const attempts = await Promise.all(responses.map((response) => json(response, 201)));
  expect(attempts[0]).toEqual(expect.objectContaining({ attemptId: expect.any(String), amount: 3200, currency: "USD" }));
  expect(attempts[1]).toEqual(attempts[0]);
  await fixture.signIn(page.request, "buyer-b");
  expect((await page.request.post(path, { data })).status()).toBe(404);
  expect(await fixture.state()).toMatchObject({ payments: [{ amount: 3200 }] });
});

test("buyer checkout remains usable in portrait and landscape RTL", async ({ page, seed }, info) => {
  const fixture = await seed({ region: "me" });
  await fixture.signIn(page.request, "buyer-a");
  const errors = pageErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/me/pay?orderId=" + fixture.id("order"));
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.getByRole("button", { name: "Crypto", exact: true }).click();
  await page.getByRole("combobox", { name: "Choose network and asset" }).selectOption("sepolia:USDC");
  await page.getByRole("radio", { name: "Pay from my wallet" }).check();
  await page.getByRole("checkbox", { name: "Refund to the address I pay from" }).check();
  await page.getByRole("button", { name: "Show payment details" }).click();
  await expect(page.getByRole("status", { name: "Receiving address" })).toBeVisible();
  await checkPage(page, info, errors);
  await page.setViewportSize({ width: 844, height: 390 });
  await checkPage(page, info, errors);
});

for (const actor of ["admin", "maker-a"] as const) {
  test(`the ${actor} can approve and complete a refund that visitors cannot mutate`, async ({ page, request, seed }) => {
    const fixture = await seed({ cryptoTransactions: ["short"], refundTransaction: true });
    await fixture.signIn(page.request, "buyer-a");
    const crypto = "/api/payments/crypto";
    const quote = await json<{ id: string }>(await page.request.post(crypto + "/quotes", { data: {
      orderId: fixture.id("order"), chain: "sepolia", asset: "USDC", method: "wallet", useSender: true,
    } }), 201);
    expect((await page.request.post(crypto + "/submissions", { data: { quoteId: quote.id, hash: fixture.id("short") } })).status()).toBe(422);
    const { refunds: [original] } = await fixture.state<{ refunds: { id: string; status: string }[] }>();
    expect(original?.status).toBe("pending_approval");
    const refund = crypto + "/refunds/" + original?.id;
    const data = { hash: fixture.id("refundHash") };
    await fixture.signIn(page.request, "guest");
    expect((await page.goto("/admin/payments"))?.status()).toBe(404);
    expect((await page.request.get(crypto + "/assets/sepolia")).status()).toBe(404);
    for (const visitor of [request, page.request]) {
      expect((await visitor.post(refund + "/approve")).status()).toBe(404);
      expect((await visitor.post(refund + "/complete", { data })).status()).toBe(404);
    }
    expect(await fixture.state()).toMatchObject({ refunds: [original] });

    await fixture.signIn(page.request, actor);
    await open(page, "/admin/payments");
    await expect(page.getByRole("heading", { name: "Payments", exact: true })).toBeVisible();
    expect(await json(await page.request.post(refund + "/approve"))).toMatchObject({ status: "awaiting_signature" });
    await fixture.signIn(page.request, "guest");
    for (const visitor of [request, page.request]) {
      expect((await visitor.post(refund + "/complete", { data })).status()).toBe(404);
    }
    expect(await fixture.state()).toMatchObject({ refunds: [{ id: original?.id, status: "awaiting_signature", txHash: null }] });
    await fixture.signIn(page.request, actor);
    expect(await json(await page.request.post(refund + "/complete", { data }))).toMatchObject({ status: "refunded" });
    expect(await fixture.state()).toMatchObject({ refunds: [{ id: original?.id, status: "refunded", txHash: data.hash }] });
  });
}

test("unsupported tokens are announced in the payment form and do not create refunds", async ({ page, seed }) => {
  const variants = ["wrong-asset", "wrong-chain", "wrong-recipient", "low-confirmations"] as const;
  const fixture = await seed({ cryptoTransactions: ["wrong-contract", ...variants] });
  const orderId = fixture.id("order");
  await fixture.signIn(page.request, "buyer-a");
  const quote = await json<{ id: string }>(await page.request.post("/api/payments/crypto/quotes", {
    data: { orderId, chain: "sepolia", asset: "USDC", method: "wallet", useSender: true },
  }), 201);
  await open(page, "/global/pay?orderId=" + orderId + "&quoteId=" + quote.id);
  const payment = page.getByRole("main");
  await payment.getByRole("textbox", { name: "Transaction hash", exact: true }).fill(fixture.id("wrong-contract"));
  await payment.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(payment.getByRole("alert")).toHaveText("This transaction is not supported.");
  for (const sample of variants) {
    const response = await page.request.post("/api/payments/crypto/submissions", { data: { quoteId: quote.id, hash: fixture.id(sample) } });
    expect(await json(response, 422)).toMatchObject({
      code: sample === "low-confirmations" ? "insufficient_confirmations" : "unsupported_transaction",
    });
  }
  expect(await fixture.state()).toMatchObject({ orders: [{ state: "pending_payment" }], refunds: [], submissions: [] });
});
