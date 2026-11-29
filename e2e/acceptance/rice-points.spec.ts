import { type APIRequestContext, type APIResponse, type Page, expect, test } from "@playwright/test";
import { assertSafety } from "../../src/lib/adapters/config";
import { json, later, moduleTest, names, open, regions, type AcceptanceFixture, acceptance } from "../support/acceptance";
import { labels } from "../support/labels";

const write = moduleTest("rice-points");
type RiceState = {
  orders: { id: string; state: string; isTest: boolean; version: number }[];
  intents: { id: string; amount: string; status: string; externalOrderId: string }[];
  orderEvents: { to: string }[];
  mockCalls: { method: string; externalOrderId?: string; amount?: string; status: number }[];
  outbox: { kind: string }[];
  productionQueue: string[];
};
const rice = "/api/rice";
async function ricePage(page: Page, fixture: AcceptanceFixture) {
  await fixture.signIn(page.request, "buyer-a");
  await open(page, "/cn/pay?orderId=" + fixture.id("order"));
}
function initiate(request: APIRequestContext, fixture: AcceptanceFixture, refundAcknowledged = true) {
  return request.post(rice + "/intents", { data: { orderId: fixture.id("order"), refundAcknowledged }, maxRedirects: 0 });
}
async function startRice(request: APIRequestContext, fixture: AcceptanceFixture) {
  const result = await initiate(request, fixture);
  expect(result.status()).toBe(303);
  const state = await fixture.state<RiceState>();
  const id = state.intents.at(-1)?.id;
  expect(id).toBeTruthy();
  return { id: id ?? "", location: result.headers().location ?? "" };
}
function returnPath(id: string) {
  return "/rice/return?rice_order_id=" + encodeURIComponent(id);
}
function finish(request: APIRequestContext, id: string): Promise<APIResponse> {
  return request.get(returnPath(id), { maxRedirects: 0 });
}

acceptance("rice-points", () => {
  test("rice-points:scope", async ({ page }) => {
    for (const region of ["cn", "eu"]) {
      const response = await page.goto("/" + region + "/pay");
      expect(response?.ok()).toBe(true);
      const option = page.getByRole("button", { name: labels["稻米按钮（仅 `/cn`）"].zh });
      if (region === "cn") await expect(option).toBeVisible();
      else await expect(option).toHaveCount(0);
    }
  });

  write("rice-points:return-paid", async ({ page, seed }) => {
    const fixture = await seed();
    await ricePage(page, fixture);
    await page.getByRole("button", { name: names("稻米按钮（仅 `/cn`）", "zh")[0], exact: true }).click();
    const confirmation = page.getByRole("checkbox", { name: names("稻米退款确认（必勾）", "zh")[0], exact: true });
    const payButton = page.getByRole("button", { name: names("支付", "zh")[3], exact: true });
    await expect(payButton).toBeDisabled();
    expect(await json(await initiate(page.request, fixture, false), 422)).toMatchObject({ code: "refund_confirmation_required" });
    await confirmation.check();
    const redirected = page.waitForResponse((response) => new URL(response.url()).pathname === rice + "/intents");
    await payButton.click();
    expect((await redirected).status()).toBe(303);
    await expect(page).toHaveURL(/\/point-checkout\/[^/]+$/);
    expect(new URL(page.url()).origin).toBe(fixture.identity.origin);
    await expect(page.getByText(names("稻米订单已创建", "zh")[0] ?? "", { exact: true })).toBeVisible();
    await expect(page.getByText(names("稻米返回提示", "zh")[0] ?? "", { exact: true })).toBeVisible();
    const state = await fixture.state<RiceState>();
    expect(state.intents).toEqual([expect.objectContaining({ amount: "10", status: "pending" })]);
    await fixture.control({ fault: { adapter: "rice-points", mode: "succeeded" } });
    await page.getByRole("link", { name: "返回应用", exact: true }).click();
    await expect(page).toHaveURL(/\/rice\/return\?rice_order_id=/);
    await expect(page.getByText(names("内测订单标记", "zh")[0] ?? "", { exact: true })).toBeVisible();
    expect(await fixture.state<RiceState>()).toMatchObject({
      orders: [{ id: fixture.id("order"), state: "paid", isTest: true }],
      intents: [{ amount: "10", status: "succeeded" }],
      orderEvents: [{ to: "paid" }], productionQueue: [],
    });
    const { outbox } = await fixture.state<RiceState>();
    expect(outbox.map((item) => item.kind)).not.toContain("maker_production");
  });

  write("rice-points:return-idempotent", async ({ page, seed }) => {
    const fixture = await seed();
    await ricePage(page, fixture);
    const { id } = await startRice(page.request, fixture);
    await fixture.control({ fault: { adapter: "rice-points", mode: "succeeded" } });
    const responses = await Promise.all([finish(page.request, id), finish(page.request, id), fixture.control({ runJobs: "rice.reconcile" })]);
    expect(responses[0].status()).toBe(200);
    expect(responses[1].status()).toBe(200);
    await open(page, returnPath(id));
    await page.reload();
    expect(await fixture.state<RiceState>()).toMatchObject({
      orders: [{ state: "paid", version: 2, isTest: true }], orderEvents: [{ to: "paid" }], intents: [{ id, status: "succeeded" }],
    });
  });

  write("rice-points:verification-mismatch", async ({ page, seed }) => {
    for (const mode of ["wrong-amount", "wrong-asset", "wrong-payee", "wrong-external-order", "wrong-intent-id", "pending", "missing-transaction"]) {
      const fixture = await seed();
      await fixture.signIn(page.request, "buyer-a");
      const { id } = await startRice(page.request, fixture);
      await fixture.control({ fault: { adapter: "rice-points", mode } });
      const response = await finish(page.request, id);
      expect(response.status()).toBe(mode === "pending" ? 200 : 422);
      expect(await fixture.state<RiceState>()).toMatchObject({ orders: [{ state: "pending_payment", version: 1 }], orderEvents: [] });
    }
    for (const mode of ["wrong-origin", "wrong-path", "wrong-create-payee"]) {
      const fixture = await seed();
      await fixture.signIn(page.request, "buyer-a");
      await fixture.control({ fault: { adapter: "rice-points", mode } });
      const response = await initiate(page.request, fixture);
      expect(response.status()).toBe(502);
      expect(response.headers().location).toBeUndefined();
      expect(await fixture.state<RiceState>()).toMatchObject({ orders: [{ state: "pending_payment", version: 1 }], intents: [], orderEvents: [] });
    }
  });

  write("rice-points:reconcile-without-return", async ({ browser, seed }) => {
    const fixture = await seed();
    const context = await browser.newContext();
    try {
      await fixture.signIn(context.request, "buyer-a");
      await startRice(context.request, fixture);
    } finally {
      await context.close();
    }
    await fixture.control({ clock: later(5), fault: { adapter: "rice-points", mode: "succeeded" }, runJobs: "rice.reconcile" });
    expect(await fixture.state<RiceState>()).toMatchObject({
      orders: [{ state: "paid", isTest: true }], intents: [{ status: "succeeded" }], orderEvents: [{ to: "paid" }],
    });
  });

  write("rice-points:expiry-and-restart", async ({ page, seed }) => {
    const fixture = await seed();
    await ricePage(page, fixture);
    const first = await startRice(page.request, fixture);
    await fixture.control({ clock: later(31), runJobs: "rice.reconcile" });
    await open(page, returnPath(first.id));
    await expect(page.getByText(names("稻米订单已过期", "zh")[0] ?? "", { exact: true })).toBeVisible();
    expect(await fixture.state<RiceState>()).toMatchObject({ orders: [{ state: "pending_payment" }], intents: [{ id: first.id, status: "expired" }] });
    const second = await startRice(page.request, fixture);
    expect(second.id).not.toBe(first.id);
    const { intents } = await fixture.state<RiceState>();
    expect(intents).toMatchObject([{ status: "expired" }, { status: "pending" }]);
    expect(intents[1]?.externalOrderId).not.toBe(intents[0]?.externalOrderId);
    expect(intents[1]?.externalOrderId).toMatch(new RegExp("^" + fixture.id("order") + "-"));
  });

  write("rice-points:idempotency-conflict", async ({ page, seed }) => {
    const fixture = await seed();
    await ricePage(page, fixture);
    const initial = await startRice(page.request, fixture);
    const same = await startRice(page.request, fixture);
    expect(same).toEqual(initial);
    await fixture.control({ fault: { adapter: "rice-points", mode: "conflicting-amount-for-key" } });
    const response = await initiate(page.request, fixture);
    expect(await json(response, 409)).toMatchObject({ code: "idempotency_conflict" });
    const state = await fixture.state<RiceState>();
    expect(state.intents).toEqual([expect.objectContaining({ id: initial.id, amount: "10" })]);
    expect(state.mockCalls).toEqual(expect.arrayContaining([expect.objectContaining({
      method: "POST", status: 409, externalOrderId: state.intents[0]?.externalOrderId,
    })]));
  });

  test("rice-points:real-asset-gate", () => {
    expect(() => assertSafety({ TARGET_KIND: "test", RICE_ASSET_KIND: "real" })).toThrow("ALLOW_REAL_RICE");
    expect(() => assertSafety({ TARGET_KIND: "test", RICE_ASSET_KIND: "demo" })).not.toThrow();
  });

  write("rice-points:fixed-amounts", async ({ page, seed }) => {
    for (const [cnyTotal, calculated] of [[1234, 123], [1235, 124], [2000, 200]] as const) {
      const fixture = await seed({ cnyTotal });
      await fixture.signIn(page.request, "buyer-a");
      expect(await json(await page.request.get(rice + "/quote?orderId=" + fixture.id("order"))))
        .toMatchObject({ cnyTotal, ricePerCny: 10, calculated, amount: "10", assetKind: "demo", expiresAt: later(15) });
      const { id } = await startRice(page.request, fixture);
      expect((await fixture.state<RiceState>()).intents).toEqual([expect.objectContaining({ id, amount: "10" })]);
    }
  });

  write("rice-points:cn-only", async ({ page, seed }) => {
    const fixture = await seed();
    await ricePage(page, fixture);
    await expect(page.getByRole("button", { name: names("稻米按钮（仅 `/cn`）", "zh")[0], exact: true })).toBeVisible();
    for (const region of regions.filter((item) => item !== "cn")) {
      await open(page, "/" + region + "/pay?orderId=" + fixture.id("order"));
      await expect(page.getByRole("button", { name: /稻米|rice points/i })).toHaveCount(0);
      await expect(page.getByRole("link", { name: /稻米|rice points/i })).toHaveCount(0);
    }
    const international = await seed({ orderRegion: "us" });
    await international.signIn(page.request, "buyer-a");
    expect(await json(await initiate(page.request, international), 422)).toMatchObject({ code: "rice_cn_only" });
    expect((await international.state<RiceState>()).intents).toEqual([]);
  });
});
