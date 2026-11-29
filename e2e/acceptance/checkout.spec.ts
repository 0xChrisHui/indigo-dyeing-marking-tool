import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { json, later, moduleTest, names, open, type AcceptanceFixture, acceptance } from "../support/acceptance";

const write = moduleTest("checkout");
const orders = "/api/orders";
type Order = {
  id: string; state: string; version: number; expectedShipAt: string; previewId: string; confirmations: boolean[];
  cnDestination?: string; refundBasisPoints?: number;
};
type CheckoutState = {
  orders: Order[];
  emails: { kind: string; lookupPath: string }[];
  orderTokens: { consumed: boolean; storedAsHash: boolean }[];
  audits: { action: string; reason: string }[];
};
function orderData(fixture: AcceptanceFixture) {
  return { cartId: fixture.id("cart"), product: "scarf", size: "standard", country: "US", quantity: 1,
    previewId: fixture.id("preview"), confirmations: [true, true, true], email: "buyer@example.invalid" };
}
async function buyer(page: Page, fixture: AcceptanceFixture, region = "us") {
  await fixture.signIn(page.request, "buyer-a");
  await open(page, "/" + region + "/checkout");
}
async function place(request: APIRequestContext, fixture: AcceptanceFixture) {
  return json<Order>(await request.post(orders, { data: orderData(fixture) }), 201);
}

acceptance("checkout", () => {
  test("checkout:shipping", async ({ request }) => {
    const quote = await request.get("/api/shipping/quote?region=cn&country=CN&cnDestination=mainland&category=scarf&quantity=1");
    expect(quote.status()).toBe(200);
    expect(await quote.json()).toMatchObject({ currency: "CNY", domesticLeg: 2000, internationalLeg: 0, total: 2000 });
    const hongKong = await request.get("/api/shipping/quote?region=cn&country=HK&cnDestination=hong-kong&category=t-shirt&quantity=2");
    expect(hongKong.status()).toBe(200);
    expect(await hongKong.json()).toMatchObject({ currency: "CNY", domesticLeg: 2000, internationalLeg: 0, total: 2000 });
  });

  write("checkout:international-shipping", async ({ page, seed }) => {
    const fixture = await seed({ usRateCentsPerKg: 1800 });
    await buyer(page, fixture);
    const [product, size, country, cost] = names("下单表单");
    await page.getByRole("combobox", { name: product, exact: true }).selectOption("scarf");
    await page.getByRole("combobox", { name: size, exact: true }).selectOption("standard");
    await page.getByRole("combobox", { name: country, exact: true }).selectOption("US");
    const quote = await json(await page.request.get("/api/shipping/quote?region=us&country=US&category=scarf&quantity=1"));
    expect(quote).toMatchObject({ currency: "USD", fx: 6.7, billableGrams: 500, domesticLeg: 149, internationalLeg: 900, total: 1049, expiresAt: later(15) });
    await expect(page.getByRole("status", { name: cost, exact: true })).toContainText(/10\.49/);
    expect(await json(await page.request.get("/api/shipping/quote?region=cn&country=CN&cnDestination=mainland&category=scarf&quantity=1")))
      .toMatchObject({ domesticLeg: 2000, internationalLeg: 0, total: 2000 });
    await page.getByRole("combobox", { name: country, exact: true }).selectOption("AQ");
    await expect(page.getByText(names("不可结算")[0] ?? "", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: names("提交订单")[0], exact: true })).toBeDisabled();
    expect(await json(await page.request.post(orders, { data: { ...orderData(fixture), country: "AQ" } }), 422))
      .toMatchObject({ code: "destination_unsupported" });
    expect((await fixture.state<CheckoutState>()).orders).toEqual([]);
  });

  write("checkout:cn-address", async ({ page, seed }) => {
    const fixture = await seed();
    await buyer(page, fixture, "cn");
    const [mainland, hongKong] = names("国内收货地区选择", "zh");
    const [destinationName, mainlandName] = mainland?.split("：") ?? [];
    const destination = page.getByRole("combobox", { name: destinationName, exact: true });
    await expect(destination.getByRole("option", { name: mainlandName, exact: true })).toBeAttached();
    await expect(destination.getByRole("option", { name: hongKong, exact: true })).toBeAttached();
    await destination.selectOption("mainland");
    const [recipient, mainlandPhone, province, city, district, mainlandAddress] = names("国内收货表单（大陆）", "zh");
    for (const name of [recipient, mainlandPhone, mainlandAddress]) await expect(page.getByRole("textbox", { name, exact: true })).toBeVisible();
    for (const name of [province, city, district]) await expect(page.getByRole("combobox", { name, exact: true })).toBeVisible();
    const data = { ...orderData(fixture), region: "cn", country: "CN", cnDestination: "mainland" };
    for (const address of [{}, { recipient: "Synthetic recipient", phone: "123", province: "fixture", city: "fixture", district: "fixture", detail: "fixture" }]) {
      expect(await json(await page.request.post(orders, { data: { ...data, address } }), 422))
        .toMatchObject({ code: "invalid_address" });
    }
    await destination.selectOption("hong-kong");
    const [, hkPhone, hkArea, hkDistrict] = names("香港收货表单", "zh");
    await expect(page.getByRole("textbox", { name: hkPhone, exact: true })).toBeVisible();
    for (const name of [hkArea, hkDistrict]) await expect(page.getByRole("combobox", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("textbox", { name: /邮编|postal code/i })).toHaveCount(0);
    await expect(page.getByText(names("国内运输说明", "zh")[0] ?? "", { exact: true })).toBeVisible();
    for (const query of [
      "country=CN&cnDestination=mainland&category=scarf&quantity=1",
      "country=CN&cnDestination=mainland&category=t-shirt&quantity=10",
      "country=HK&cnDestination=hong-kong&category=tote&quantity=2",
    ]) {
      expect(await json(await page.request.get("/api/shipping/quote?region=cn&" + query)))
        .toMatchObject({ currency: "CNY", domesticLeg: 2000, internationalLeg: 0, total: 2000 });
    }
    expect((await fixture.state<CheckoutState>()).orders).toEqual([]);
  });

  write("checkout:place-and-lookup", async ({ page, browser, seed }) => {
    const fixture = await seed();
    await buyer(page, fixture);
    const submit = page.getByRole("button", { name: names("提交订单")[0], exact: true });
    await expect(submit).toBeDisabled();
    for (const name of names("三项确认")) await page.getByRole("checkbox", { name, exact: true }).check();
    await page.getByRole("textbox", { name: "Email", exact: true }).fill("buyer@example.invalid");
    await submit.click();
    await expect(page.getByRole("heading", { name: names("订单页")[0], exact: true })).toBeVisible();
    const state = await fixture.state<CheckoutState>();
    expect(state.orders).toEqual([expect.objectContaining({ state: "pending_payment" })]);
    expect(state.emails).toEqual([expect.objectContaining({ kind: "order_confirmation", lookupPath: expect.stringMatching(/^\/us\/orders\/lookup\?token=/) })]);
    const path = state.emails[0]?.lookupPath ?? "";
    const other = await browser.newContext();
    try {
      const visitor = await other.newPage();
      await open(visitor, path);
      await visitor.getByRole("button", { name: "Look up order", exact: true }).click();
      await expect(visitor.getByRole("heading", { name: names("订单页")[0], exact: true })).toBeVisible();
      await visitor.goto(path + "invalid");
      await expect(visitor.getByText("Order not found", { exact: true })).toBeVisible();
    } finally {
      await other.close();
    }
    await fixture.signIn(page.request, "admin");
    await open(page, "/debug");
    await expect(page.getByText(state.orders[0]?.id ?? "missing", { exact: false })).toBeVisible();
    await expect(page.getByText("buyer@example.invalid", { exact: false })).toHaveCount(0);
  });

  write("checkout:double-submit", async ({ page, seed }) => {
    const fixture = await seed();
    await buyer(page, fixture);
    const results = await Promise.all([1, 2].map(() => page.request.post(orders, { data: orderData(fixture) })));
    expect(results.map((result) => result.status()).sort()).toEqual([200, 201]);
    const [first, second] = await Promise.all(results.map((result) => result.json()));
    expect(first.id).toBe(second.id);
    expect(await fixture.state<CheckoutState>()).toMatchObject({ orders: [{ id: first.id }], emails: [{ kind: "order_confirmation" }] });
  });

  write("checkout:production-dates", async ({ page, seed }) => {
    for (const pause of [false, true]) {
      const fixture = await seed({ pauseDays: pause ? 7 : 0 });
      await buyer(page, fixture);
      const order = await place(page.request, fixture);
      await fixture.signIn(page.request, "admin");
      const action = await page.request.post(orders + "/" + order.id + "/transition", { data: { state: "paid", expectedVersion: order.version } });
      expect(await json(action)).toMatchObject({ state: "paid", expectedShipAt: later((pause ? 15 : 8) * 1440) });
      expect((await fixture.state<CheckoutState>()).orders).toEqual([expect.objectContaining({ expectedShipAt: later((pause ? 15 : 8) * 1440) })]);
    }
  });

  write("checkout:cancel-rules", async ({ page, seed }) => {
    for (const [minute, refundBasisPoints] of [[30, 10_000], [61, 8000]] as const) {
      const fixture = await seed({ orderState: "paid" });
      await fixture.control({ clock: later(minute) });
      await fixture.signIn(page.request, "buyer-a");
      const id = fixture.id("order");
      await open(page, "/us/orders/" + id);
      await page.getByRole("button", { name: names("取消")[0], exact: true }).click();
      await expect(page.getByRole("status")).toContainText(/cancelled/i);
      expect((await fixture.state<CheckoutState>()).orders).toEqual([expect.objectContaining({ id, state: "cancelled", refundBasisPoints })]);
    }
  });

  write("checkout:preview-snapshot", async ({ page, seed }) => {
    const fixture = await seed();
    await buyer(page, fixture);
    const order = await place(page.request, fixture);
    expect((await fixture.state<CheckoutState>()).orders).toEqual([expect.objectContaining({
      id: order.id, previewId: fixture.id("preview"), previewSnapshot: expect.objectContaining({ imageRoute: expect.any(String) }),
      confirmations: [true, true, true],
    })]);
  });

  write("checkout:illegal-transitions", async ({ page, seed }) => {
    for (const [orderState, next, isTest, reason] of [
      ["shipped", "pending_payment", false, "invalid_transition"],
      ["paid", "in_production", true, "test_order"],
    ] as const) {
      const fixture = await seed({ orderState, isTest });
      await fixture.signIn(page.request, "admin");
      const response = await page.request.post(orders + "/" + fixture.id("order") + "/transition", { data: { state: next, expectedVersion: 1 } });
      expect(await json(response, 409)).toMatchObject({ code: reason });
      expect(await fixture.state<CheckoutState>()).toMatchObject({ orders: [{ state: orderState, version: 1 }],
        audits: [expect.objectContaining({ action: "order_transition_rejected", reason })] });
    }
  });

  write("checkout:atomic-lookup", async ({ page, request, seed }) => {
    const fixture = await seed();
    await buyer(page, fixture);
    await place(page.request, fixture);
    const { emails } = await fixture.state<CheckoutState>();
    const path = emails[0]?.lookupPath ?? "";
    expect(path).toMatch(/^\/us\/orders\/lookup\?token=/);
    const token = new URL(path, "http://localhost").searchParams.get("token");
    expect((await request.get(path)).status()).toBe(200);
    expect((await fixture.state<CheckoutState>()).orderTokens).toEqual([{ consumed: false, storedAsHash: true }]);
    const results = await Promise.all([request, page.request].map((client) => client.post(orders + "/lookup/redeem", { data: { token } })));
    expect(results.map((result) => result.status()).sort()).toEqual([200, 404]);
    expect((await fixture.state<CheckoutState>()).orderTokens).toEqual([{ consumed: true, storedAsHash: true }]);

    const expired = await seed();
    await buyer(page, expired);
    await place(page.request, expired);
    const expiredPath = (await expired.state<CheckoutState>()).emails[0]?.lookupPath ?? "";
    await expired.control({ clock: later(1441) });
    const expiredToken = new URL(expiredPath, "http://localhost").searchParams.get("token");
    expect((await request.post(orders + "/lookup/redeem", { data: { token: expiredToken } })).status()).toBe(404);
    expect((await expired.state<CheckoutState>()).orderTokens).toEqual([{ consumed: false, storedAsHash: true }]);
  });
});
