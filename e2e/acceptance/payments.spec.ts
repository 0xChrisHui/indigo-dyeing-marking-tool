import { createHmac, randomUUID } from "node:crypto";
import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { assertTestChain } from "../../src/lib/adapters/config";
import { testAssets } from "../../src/lib/crypto/addresses";
import { fixedTime, json, later, moduleTest, names, open, type AcceptanceFixture, acceptance } from "../support/acceptance";
import { assertMockApplication } from "../support/assert-target";

const write = moduleTest("payments");
const pay = "/api/payments";
const stripeWebhook = "/api/webhooks/stripe";
const exampleRefundAddress = "0x0000000000000000000000000000000000000001";
const differentRefundAddress = "0x0000000000000000000000000000000000000002";
type PaymentState = {
  orders: { id: string; state: string; version: number; isTest: boolean }[];
  payments: { orderId: string; amount: number; status: string }[];
  events: { eventId: string; id: string }[];
  outbox: { kind: string }[];
  audits: { kind: string; id: string }[];
  orderEvents: { to: string }[];
  exceptions: { code: string }[];
  submissions: { hash: string; orderId: string | null; code: string }[];
  refunds: { id: string; status: string; amountAtomic: string; address: string }[];
  quotes: { id: string; address: string; amountAtomic: string; tailAtomic: string }[];
};
type CryptoQuote = { id: string; address: string; amountAtomic: string; tailAtomic: string; expiresAt: string };
async function paymentPage(page: Page, fixture: AcceptanceFixture) {
  await fixture.signIn(page.request, "buyer-a");
  await open(page, "/global/pay?orderId=" + fixture.id("order"));
}

acceptance("payments", () => {
  test("payments:callback", async ({ request, page, baseURL }) => {
    await page.goto("/global/pay");
    await expect(page.getByText(names("支付")[0] ?? "", { exact: true })).toBeVisible();
    expect(baseURL).toBeTruthy();
    await assertMockApplication(baseURL ?? "", process.env);
    const result = await request.post("/api/webhooks/stripe", {
      headers: { "Stripe-Signature": "invalid-fixture" },
      data: { id: "fixture-invalid-signature", type: "checkout.session.completed" },
    });
    expect([400, 401, 403]).toContain(result.status());
  });

async function startCard(page: Page, fixture: AcceptanceFixture, data: Record<string, unknown> = {}) {
  return json<{ attemptId: string; amount: number }>(await page.request.post(pay + "/stripe/intents", {
    data: { orderId: fixture.id("order"), ...data },
  }), 201);
}

function stripeEvent(fixture: AcceptanceFixture, attemptId: string, signingValue: string, eventType = "checkout.session.completed", signedAt = fixedTime, createdAt = signedAt) {
  const data = JSON.stringify({ id: "fixture-" + randomUUID(), type: eventType, created: Date.parse(createdAt) / 1000, data: { object: {
    id: attemptId, client_reference_id: fixture.id("order"), amount_total: 2500, currency: "usd",
    payment_status: eventType === "checkout.session.completed" ? "paid" : "unpaid",
  } } });
  const timestamp = Date.parse(signedAt) / 1000;
  const digest = createHmac("sha256", signingValue).update(timestamp + "." + data).digest("hex");
  return { data, headers: { ...fixture.headers, "content-type": "application/json", "stripe-signature": "t=" + timestamp + ",v1=" + digest } };
}

async function chooseCrypto(page: Page) {
  await page.getByRole("button", { name: names("支付")[2], exact: true }).click();
}

async function quote(request: APIRequestContext, orderId: string, input: Record<string, unknown> = {}) {
  return request.post(pay + "/crypto/quotes", {
    data: { orderId, chain: "sepolia", asset: "USDC", method: "wallet", useSender: true, ...input },
  });
}

function submission(request: APIRequestContext, quoteId: string, hash: string) {
  return request.post(pay + "/crypto/submissions", { data: { quoteId, hash } });
}

  write("payments:card-paid", async ({ page, request, seed }) => {
    const stripeSigningValue = randomUUID();
    const fixture = await seed({ orderAmount: 2500, stripeSigningValue });
    await paymentPage(page, fixture);
    await page.getByRole("button", { name: names("支付")[1], exact: true }).click();
    const intent = page.waitForResponse((response) => response.url().endsWith("/stripe/intents") && response.request().method() === "POST");
    await page.getByRole("button", { name: names("支付")[3], exact: true }).click();
    const started = await intent;
    expect(started.status()).toBe(201);
    const { attemptId, amount } = await started.json();
    expect(amount).toBe(2500);
    expect((await request.post(stripeWebhook, stripeEvent(fixture, attemptId, stripeSigningValue))).status()).toBe(200);
    const state = await fixture.state<PaymentState>();
    expect(state.orders).toEqual([expect.objectContaining({ id: fixture.id("order"), state: "paid", isTest: true })]);
    expect(state.payments).toEqual([expect.objectContaining({ amount: 2500, status: "succeeded" })]);
    expect(state.events).toHaveLength(1);
    await fixture.signIn(page.request, "admin");
    await open(page, "/debug");
    await expect(page.getByText(state.events[0]?.id ?? "missing", { exact: false })).toBeVisible();
  });

  write("payments:webhook-deduplication", async ({ page, request, seed }) => {
    const stripeSigningValue = randomUUID();
    const fixture = await seed({ orderAmount: 2500, stripeSigningValue });
    await paymentPage(page, fixture);
    const { attemptId } = await startCard(page, fixture);
    const event = stripeEvent(fixture, attemptId, stripeSigningValue);
    const results = await Promise.all([1, 2, 3].map(() => request.post(stripeWebhook, event)));
    expect(results.map((response) => response.status())).toEqual([200, 200, 200]);
    const state = await fixture.state<PaymentState>();
    expect(state.events).toHaveLength(1);
    expect(state.orders).toEqual([expect.objectContaining({ state: "paid", version: 2 })]);
    expect(state.orderEvents).toEqual([expect.objectContaining({ to: "paid" })]);
    expect(state.outbox).toEqual([expect.objectContaining({ kind: "payment_confirmed" })]);
  });

  write("payments:signature-rejected", async ({ page, request, seed }) => {
    const fixture = await seed({ orderAmount: 2500, stripeSigningValue: randomUUID() });
    await paymentPage(page, fixture);
    const { attemptId } = await startCard(page, fixture);
    expect((await request.post(stripeWebhook, stripeEvent(fixture, attemptId, randomUUID()))).status()).toBe(400);
    const state = await fixture.state<PaymentState>();
    expect(state).toMatchObject({ orders: [{ state: "pending_payment", version: 1 }], events: [], outbox: [],
      audits: [{ kind: "stripe_signature_rejected", id: expect.any(String) }] });
    await fixture.signIn(page.request, "admin");
    await open(page, "/debug");
    await expect(page.getByText(state.audits[0]?.id ?? "missing", { exact: false })).toBeVisible();
  });

  write("payments:server-amount", async ({ page, seed }) => {
    const fixture = await seed({ orderAmount: 2500 });
    await paymentPage(page, fixture);
    await page.route("**/api/payments/stripe/intents", async (route) => {
      await route.continue({ postData: { ...route.request().postDataJSON(), amount: 1, currency: "USD" } });
    });
    await page.getByRole("button", { name: names("支付")[1], exact: true }).click();
    const started = page.waitForResponse("**/api/payments/stripe/intents");
    await page.getByRole("button", { name: names("支付")[3], exact: true }).click();
    const response = await started;
    expect(response.status()).toBe(201);
    expect(await response.json()).toMatchObject({ amount: 2500 });
    expect((await fixture.state<PaymentState>()).payments).toEqual([expect.objectContaining({ amount: 2500, currency: "USD" })]);
  });

  write("payments:crypto", async ({ page, seed }) => {
    const fixture = await seed();
    await paymentPage(page, fixture);
    await chooseCrypto(page);
    const result = await json<CryptoQuote>(await quote(page.request, fixture.id("order")), 201);
    expect(result).toMatchObject({ id: expect.any(String), expiresAt: later(15) });
    expect(BigInt(result.amountAtomic)).toBeGreaterThan(0n);
    expect((await fixture.state<PaymentState>()).quotes).toEqual([expect.objectContaining({ id: result.id, amountAtomic: result.amountAtomic })]);
  });

  write("payments:reconcile-missing-webhook", async ({ page, seed }) => {
    for (const mode of ["paid-without-webhook", "unreachable"] as const) {
      const fixture = await seed({ orderAmount: 2500 });
      await fixture.control({ fault: { adapter: "stripe", mode } });
      await paymentPage(page, fixture);
      await startCard(page, fixture);
      await fixture.control({ clock: later(29), runJobs: "payments.reconcile" });
      expect(await fixture.state<PaymentState>()).toMatchObject({ orders: [{ state: "pending_payment" }], exceptions: [] });
      await fixture.control({ clock: later(31), runJobs: "payments.reconcile" });
      const state = await fixture.state<PaymentState>();
      expect(state.orders).toEqual([expect.objectContaining({ state: mode === "paid-without-webhook" ? "paid" : "pending_payment" })]);
      expect(state.exceptions).toEqual(mode === "paid-without-webhook" ? [] : [expect.objectContaining({ code: "paid_unconfirmed" })]);
    }
  });

  write("payments:transaction-races", async ({ page, request, seed }) => {
    const stripeSigningValue = randomUUID();
    const fixture = await seed({ orderAmount: 2500, stripeSigningValue });
    await paymentPage(page, fixture);
    const { attemptId } = await startCard(page, fixture);
    await fixture.control({ clock: later(31), fault: { adapter: "stripe", mode: "paid-without-webhook" } });
    const completed = stripeEvent(fixture, attemptId, stripeSigningValue, "checkout.session.completed", later(31));
    await fixture.control({ fault: { adapter: "payment-transaction", mode: "abort-once-before-commit" } });
    const failure = await request.post(stripeWebhook, completed);
    expect(failure.status()).toBe(503);
    expect(await fixture.state<PaymentState>()).toMatchObject({ events: [], orderEvents: [], outbox: [], orders: [{ state: "pending_payment", version: 1 }] });
    const [webhook, cancellation] = await Promise.all([
      request.post(stripeWebhook, completed),
      page.request.post("/api/orders/" + fixture.id("order") + "/cancel", { data: { expectedVersion: 1 } }),
      fixture.control({ runJobs: "payments.reconcile" }),
    ]);
    expect(webhook.status()).toBe(200);
    expect((await request.post(stripeWebhook, stripeEvent(fixture, attemptId, stripeSigningValue, "checkout.session.expired", later(31), fixedTime))).status()).toBe(200);
    const state = await fixture.state<PaymentState>();
    expect(state.events).toHaveLength(2);
    expect(state.orders).toHaveLength(1);
    if (cancellation.status() === 200) {
      expect(state.orders[0]).toMatchObject({ state: "cancelled", version: 2 });
      expect(state.orderEvents).toEqual([expect.objectContaining({ to: "cancelled" })]);
      expect(state.exceptions).toEqual([expect.objectContaining({ code: "payment_after_cancellation" })]);
      expect(state.outbox.filter((entry) => entry.kind === "payment_confirmed")).toHaveLength(0);
    } else {
      expect(cancellation.status()).toBe(409);
      expect(state.orders[0]).toMatchObject({ state: "paid", version: 2 });
      expect(state.orderEvents).toEqual([expect.objectContaining({ to: "paid" })]);
      expect(state.outbox.filter((entry) => entry.kind === "payment_confirmed")).toHaveLength(1);
    }
  });

  test("payments:mainnet-config", () => {
    for (const chain of ["ethereum-mainnet", "bitcoin-mainnet"]) {
      expect(() => assertTestChain(chain, { TARGET_KIND: "test" })).toThrow("ALLOW_MAINNET");
    }
    expect(() => assertTestChain("sepolia", { TARGET_KIND: "test" })).not.toThrow();
  });

  write("payments:crypto-choice", async ({ page, seed }) => {
    const fixture = await seed();
    await paymentPage(page, fixture);
    await chooseCrypto(page);
    await expect(page.getByRole("combobox", { name: names("链与资产选择")[0], exact: true })).toBeVisible();
    for (const name of names("加密货币付款方式")) await expect(page.getByRole("radio", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("status", { name: "Receiving address", exact: true })).toHaveCount(0);
    await expect(page.getByRole("img", { name: "Payment QR code", exact: true })).toHaveCount(0);
    await expect(page.getByText(/\b(?:0x[0-9a-f]{40}|tb1[0-9a-z]{25,})\b/i)).toHaveCount(0);
    expect((await fixture.state<PaymentState>()).quotes).toEqual([]);
  });

  write("payments:crypto-refund-address-validation", async ({ page, seed }) => {
    const fixture = await seed();
    await paymentPage(page, fixture);
    await chooseCrypto(page);
    const select = page.getByRole("combobox", { name: names("链与资产选择")[0], exact: true });
    await select.selectOption("sepolia:USDC");
    await page.getByRole("radio", { name: names("加密货币付款方式")[1], exact: true }).check();
    await expect(page.getByText(names("退款地址提示")[0] ?? "", { exact: true })).toBeVisible();
    const confirm = page.getByRole("button", { name: "Show payment details", exact: true });
    await expect(confirm).toBeDisabled();
    const [first, second] = names("退款地址").map((name) => page.getByRole("textbox", { name, exact: true }));
    await first?.fill("invalid-address");
    await second?.fill("invalid-address");
    await expect(confirm).toBeDisabled();
    await first?.fill(exampleRefundAddress);
    await second?.fill(differentRefundAddress);
    await expect(confirm).toBeDisabled();
    await select.selectOption("bitcoin-testnet3:BTC");
    await page.getByRole("radio", { name: names("加密货币付款方式")[0], exact: true }).check();
    await expect(first ?? page.getByRole("textbox", { name: "Refund address" })).toBeVisible();
    await expect(confirm).toBeDisabled();
    for (const [input, code] of [
      [{ method: "exchange", useSender: false }, "refund_address_required"],
      [{ method: "exchange", useSender: false, refundAddress: "invalid-address", confirmRefundAddress: "invalid-address" }, "refund_address_invalid"],
      [{ method: "exchange", useSender: false, refundAddress: exampleRefundAddress, confirmRefundAddress: differentRefundAddress }, "refund_address_mismatch"],
      [{ chain: "bitcoin-testnet3", asset: "BTC" }, "refund_address_required"],
    ] as const) {
      expect(await json(await quote(page.request, fixture.id("order"), input), 422)).toMatchObject({ code });
    }
    expect((await fixture.state<PaymentState>()).quotes).toEqual([]);
  });

  write("payments:crypto-quote-display", async ({ page, seed }) => {
    const fixture = await seed({ orderAmount: 2500, usdcUsdRate: 1 });
    await paymentPage(page, fixture);
    await chooseCrypto(page);
    await page.getByRole("combobox", { name: names("链与资产选择")[0], exact: true }).selectOption("sepolia:USDC");
    await page.getByRole("radio", { name: names("加密货币付款方式")[0], exact: true }).check();
    await page.getByRole("checkbox", { name: names("使用付款地址")[0], exact: true }).check();
    await page.getByRole("button", { name: "Show payment details", exact: true }).click();
    expect(testAssets.sepolia.address, "Maintainer-approved testnet address").toEqual(expect.any(String));
    await expect(page.getByRole("status", { name: "Receiving address", exact: true })).toHaveText(testAssets.sepolia.address ?? "missing");
    await expect(page.getByRole("img", { name: "Payment QR code", exact: true })).toBeVisible();
    await expect(page.getByRole("timer")).toHaveText(/^(?:15:00|14:[0-5][0-9])$/);
    for (const key of ["金额提示", "链提示"] as const) await expect(page.getByText(names(key)[0] ?? "", { exact: true })).toBeVisible();
    const { quotes } = await fixture.state<PaymentState>();
    expect(quotes).toHaveLength(1);
    const tail = BigInt(quotes[0]?.tailAtomic ?? "0");
    expect(tail).toBeGreaterThan(0n);
    expect(tail).toBeLessThanOrEqual(500_000n);
    const amount = BigInt(quotes[0]?.amountAtomic ?? "0");
    expect(amount).toBe(25_000_000n + tail);
    const normalized = (Number(amount) / 1_000_000).toFixed(6);
    await expect(page.getByRole("status", { name: "Amount due", exact: true })).toHaveText(normalized + " USDC");
  });

  write("payments:crypto-sufficient", async ({ page, seed }) => {
    const fixture = await seed({ cryptoTransactions: ["exact"] });
    await paymentPage(page, fixture);
    const result = await json<CryptoQuote>(await quote(page.request, fixture.id("order")), 201);
    await open(page, "/global/pay?orderId=" + fixture.id("order") + "&quoteId=" + result.id);
    const [hash, submit] = names("提交交易");
    await page.getByRole("textbox", { name: hash, exact: true }).fill(fixture.id("exact"));
    await page.getByRole("button", { name: submit, exact: true }).click();
    await expect(page.getByText(names("内测订单标记")[0] ?? "", { exact: true })).toBeVisible();
    expect(await fixture.state<PaymentState>()).toMatchObject({ orders: [{ state: "paid", isTest: true }],
      submissions: [{ hash: fixture.id("exact"), orderId: fixture.id("order"), code: "accepted" }], refunds: [] });
  });

  write("payments:crypto-amount-mismatch", async ({ page, seed }) => {
    for (const [sample, code, delta] of [["short", "underpaid", -1n], ["excess", "overpaid", 1n]] as const) {
      const fixture = await seed({ cryptoTransactions: [sample] });
      await paymentPage(page, fixture);
      const result = await json<CryptoQuote>(await quote(page.request, fixture.id("order")), 201);
      expect(await json(await submission(page.request, result.id, fixture.id(sample)), 422)).toMatchObject({ code });
      expect(await fixture.state<PaymentState>()).toMatchObject({ orders: [{ state: "pending_payment" }],
        refunds: [{ status: "pending_approval", amountAtomic: (BigInt(result.amountAtomic) + delta - 1n).toString() }] });
    }
  });

  write("payments:crypto-duplicate-hash", async ({ page, seed }) => {
    const fixture = await seed({ orderCount: 2, cryptoTransactions: ["exact"] });
    await paymentPage(page, fixture);
    const initial = await json<CryptoQuote>(await quote(page.request, fixture.id("order")), 201);
    const second = await json<CryptoQuote>(await quote(page.request, fixture.id("order2")), 201);
    expect(second.amountAtomic).not.toBe(initial.amountAtomic);
    expect((await submission(page.request, initial.id, fixture.id("exact"))).status()).toBe(200);
    expect(await json(await submission(page.request, second.id, fixture.id("exact")), 409)).toMatchObject({ code: "duplicate_hash" });
    expect(await fixture.state<PaymentState>()).toMatchObject({ orders: [{ state: "paid" }, { state: "pending_payment" }],
      submissions: [{ hash: fixture.id("exact"), orderId: fixture.id("order") }] });
  });

  write("payments:crypto-non-whitelisted", async ({ page, seed }) => {
    for (const sample of ["wrong-contract", "wrong-asset", "wrong-chain", "wrong-recipient", "low-confirmations"]) {
      const fixture = await seed({ cryptoTransactions: [sample] });
      await paymentPage(page, fixture);
      const active = await json<CryptoQuote>(await quote(page.request, fixture.id("order")), 201);
      const code = sample === "low-confirmations" ? "insufficient_confirmations" : "unsupported_transaction";
      if (sample === "wrong-contract") {
        await open(page, "/global/pay?orderId=" + fixture.id("order") + "&quoteId=" + active.id);
        const [hash, submit] = names("提交交易");
        await page.getByRole("textbox", { name: hash, exact: true }).fill(fixture.id(sample));
        const response = page.waitForResponse("**/api/payments/crypto/submissions");
        await page.getByRole("button", { name: submit, exact: true }).click();
        const rejected = await response;
        expect(rejected.status()).toBe(422);
        expect(await rejected.json()).toMatchObject({ code });
        // Scoped to main: Next.js injects its own route announcer with role="alert", which a page-wide locator also matches.
        await expect(page.locator("main").getByRole("alert")).toContainText(/not supported|unsupported/i);
      } else {
        expect(await json(await submission(page.request, active.id, fixture.id(sample)), 422)).toMatchObject({ code });
      }
      expect(await fixture.state<PaymentState>()).toMatchObject({ orders: [{ state: "pending_payment" }], refunds: [] });
    }
  });

  write("payments:crypto-late", async ({ page, seed }) => {
    const fixture = await seed({ cryptoTransactions: ["late"] });
    await paymentPage(page, fixture);
    const active = await json<CryptoQuote>(await quote(page.request, fixture.id("order")), 201);
    await fixture.control({ clock: later(16) });
    expect(await json(await submission(page.request, active.id, fixture.id("late")), 422)).toMatchObject({ code: "outside_quote_window" });
    expect(await fixture.state<PaymentState>()).toMatchObject({
      orders: [{ state: "pending_payment" }], submissions: [{ orderId: null, code: "pending_review" }],
      refunds: [{ status: "pending_approval" }],
    });
  });

  write("payments:crypto-refund", async ({ page, seed }) => {
    const fixture = await seed({ cryptoTransactions: ["short"], refundTransaction: true });
    await paymentPage(page, fixture);
    const active = await json<CryptoQuote>(await quote(page.request, fixture.id("order"), {
      method: "exchange", useSender: false, refundAddress: exampleRefundAddress, confirmRefundAddress: exampleRefundAddress,
    }), 201);
    expect((await submission(page.request, active.id, fixture.id("short"))).status()).toBe(422);
    await fixture.signIn(page.request, "admin");
    await open(page, "/admin/payments");
    const [approve, awaiting, refunded] = names("退款审批");
    await page.getByRole("button", { name: approve, exact: true }).click();
    await expect(page.getByText(awaiting ?? "", { exact: true })).toBeVisible();
    await expect(page.getByText(exampleRefundAddress, { exact: true })).toBeVisible();
    const state = await fixture.state<PaymentState>();
    expect(state.refunds).toEqual([expect.objectContaining({ status: "awaiting_signature", address: exampleRefundAddress,
      amountAtomic: (BigInt(active.amountAtomic) - 2n).toString() })]);
    await page.getByRole("textbox", { name: names("提交交易")[0], exact: true }).fill(fixture.id("refundHash"));
    await page.getByRole("button", { name: names("提交交易")[1], exact: true }).click();
    await expect(page.getByText(refunded ?? "", { exact: true })).toBeVisible();
    expect((await fixture.state<PaymentState>()).refunds).toEqual([expect.objectContaining({ id: state.refunds[0]?.id,
      status: "refunded", txHash: fixture.id("refundHash") })]);
  });

  write("payments:crypto-address-immutable", async ({ page, seed }) => {
    const fixture = await seed();
    await fixture.signIn(page.request, "admin");
    await open(page, "/admin/payments");
    const path = pay + "/crypto/assets/sepolia";
    const before = await json(await page.request.get(path));
    expect(before).toMatchObject({ address: testAssets.sepolia.address });
    expect(await json(await page.request.patch(path, { data: { address: differentRefundAddress } }), 403))
      .toMatchObject({ code: "protected_config" });
    expect(await json(await page.request.get(path))).toEqual(before);
  });

  write("payments:crypto-mainnet-rejected", async ({ page, seed }) => {
    const fixture = await seed();
    await paymentPage(page, fixture);
    expect(await json(await quote(page.request, fixture.id("order"), { chain: "ethereum-mainnet" }), 422))
      .toMatchObject({ code: "unsupported_network" });
    expect((await fixture.state<PaymentState>()).quotes).toEqual([]);
  });
});
