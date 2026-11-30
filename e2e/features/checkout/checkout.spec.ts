import { expect, test as base } from "@playwright/test";
import { later, moduleTest, open } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";

const test = moduleTest("checkout");

test("repeated checkout keeps one Mock confirmation and performs no external delivery", async ({ page, seed }) => {
  const fixture = await seed();
  await fixture.signIn(page.request, "buyer-a");
  const data = {
    cartId: fixture.id("cart"), previewId: fixture.id("preview"), country: "US", product: "scarf", size: "standard", quantity: 1,
    confirmations: [true, true, true], email: "buyer@example.invalid",
  };
  const created = await page.request.post("/api/orders", { data });
  expect(created.status()).toBe(201);
  const repeated = await page.request.post("/api/orders", { data });
  expect(repeated.status()).toBe(200);
  expect(await repeated.json()).toEqual(await created.json());
  const { emails } = await fixture.state<{ emails: { kind: string; lookupPath: string }[] }>();
  expect(emails.map(({ kind }) => kind)).toEqual(["order_confirmation"]);
  expect(emails[0]?.lookupPath.startsWith("/us/orders/lookup?token=")).toBe(true);
  const health = await page.request.get("/api/health");
  expect(health.ok()).toBe(true);
  expect(await health.json()).toMatchObject({ modes: { email: "mock" }, realCalls: 0 });
});

test("locked shipping quote is bound to cart inputs, fixture ownership and time", async ({ page, seed }) => {
  const fixture = await seed();
  await fixture.signIn(page.request, "buyer-a");
  const quote = await page.request.get("/api/shipping/quote?region=us&country=US&category=scarf&quantity=1");
  expect(quote.ok()).toBe(true);
  const { quoteToken } = await quote.json();
  const input = {
    cartId: fixture.id("cart"), previewId: fixture.id("preview"), country: "US", product: "scarf", size: "standard", quantity: 1,
    confirmations: [true, true, true], email: "buyer@example.invalid", quoteToken,
  };
  const mismatch = await page.request.post("/api/orders", { data: { ...input, quantity: 2 } });
  expect(mismatch.status()).toBe(422);
  expect(await mismatch.json()).toEqual({ code: "quote_invalid_or_expired" });
  await fixture.control({ clock: later(15) });
  const expired = await page.request.post("/api/orders", { data: input });
  expect(expired.status()).toBe(422);
  expect(await expired.json()).toEqual({ code: "quote_invalid_or_expired" });
  const refreshed = await page.request.get("/api/shipping/quote?region=us&country=US&category=scarf&quantity=1");
  const freshQuote = await refreshed.json();
  const created = await page.request.post("/api/orders", { data: { ...input, quoteToken: freshQuote.quoteToken } });
  expect(created.status()).toBe(201);
  const { id, version } = await created.json();
  await fixture.signIn(page.request, "buyer-b");
  expect((await page.request.get("/api/orders/" + id)).status()).toBe(404);
  expect((await page.request.post("/api/orders/" + id + "/cancel", { data: { expectedVersion: version } })).status()).toBe(404);
  await fixture.signIn(page.request, "buyer-a");
  expect(await (await page.request.get("/api/orders/" + id)).json()).not.toHaveProperty("buyerEmail");
});

test("paid order deadlines are scoped and send a single late notice", async ({ page, seed }) => {
  const fixture = await seed({ orderState: "pending_payment" });
  await fixture.signIn(page.request, "admin");
  const response = await page.request.post("/api/orders/" + fixture.id("order") + "/transition", {
    data: { state: "paid", expectedVersion: 1 },
  });
  expect(response.ok()).toBe(true);
  await fixture.control({ clock: later(8 * 1440 + 1), runJobs: "checkout.scan" });
  await fixture.control({ clock: later(8 * 1440 + 2), runJobs: "checkout.scan" });
  const state = await fixture.state<{ emails: { kind: string }[] }>();
  expect(state.emails.filter(({ kind }) => kind === "order_delayed")).toHaveLength(1);
  expect(state.emails).toHaveLength(2);
});

base("checkout layout is usable across RTL viewports", async ({ page }, info) => {
  const errors = pageErrors(page);
  await open(page, "/me/checkout");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Product", exact: true })).toBeVisible();
  await checkPage(page, info, errors);
  await page.setViewportSize({ width: 844, height: 390 });
  await checkPage(page, info, errors);
});

test("Hong Kong checkout records the destination and keeps contact details private", async ({ page, seed }, info) => {
  const fixture = await seed();
  const errors = pageErrors(page);
  await fixture.signIn(page.request, "buyer-a");
  await open(page, "/cn/checkout");
  await page.getByRole("combobox", { name: "收货地区", exact: true }).selectOption("hong-kong");
  await page.getByRole("textbox", { name: "收货人", exact: true }).fill("示例收货人");
  await page.getByRole("textbox", { name: "手机号（+852）", exact: true }).fill("+85200000000");
  await page.getByRole("combobox", { name: "地区", exact: true }).selectOption("kowloon");
  await page.getByRole("combobox", { name: "区份", exact: true }).selectOption({ label: "九龍城區" });
  await page.getByRole("textbox", { name: "详细地址", exact: true }).fill("示例地址");
  await page.getByRole("textbox", { name: "邮箱", exact: true }).fill("buyer@example.invalid");
  for (const name of ["我理解预览仅为示意", "我拥有该图片的使用权", "我理解关税和进口税由我承担"]) {
    await page.getByRole("checkbox", { name, exact: true }).check();
  }
  await checkPage(page, info, errors);
  await page.getByRole("button", { name: "提交订单", exact: true }).click();
  await expect(page.getByRole("heading", { name: "订单状态", exact: true })).toBeVisible();
  const { orders } = await fixture.state<{ orders: { id: string; cnDestination: string }[] }>();
  expect(orders).toEqual([expect.objectContaining({ cnDestination: "hong-kong" })]);
  const result = await page.request.get("/api/orders/" + orders[0]?.id);
  expect(result.ok()).toBe(true);
  const publicOrder = await result.json();
  expect(publicOrder).not.toHaveProperty("address");
  expect(publicOrder).not.toHaveProperty("buyerEmail");
});
