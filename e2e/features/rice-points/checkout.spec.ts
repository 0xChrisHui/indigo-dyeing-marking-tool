import { expect } from "@playwright/test";
import { moduleTest, open } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";

const test = moduleTest("rice-points");

test("concurrent creation reuses one intent and a return cannot assert its own payment", async ({ page, seed }) => {
  const fixture = await seed();
  const orderId = fixture.id("order");
  await fixture.signIn(page.request, "buyer-a");
  const foreignForm = await page.request.post("/api/rice/intents", {
    form: { orderId, refundAcknowledged: "true" }, maxRedirects: 0,
    headers: { origin: "null", "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate" },
  });
  expect(foreignForm.status()).toBe(404);
  const data = { orderId, refundAcknowledged: true, amount: "1" };
  const responses = await Promise.all([0, 1].map(() =>
    page.request.post("/api/rice/intents", { data, maxRedirects: 0 })));
  for (const response of responses) expect(response.status()).toBe(303);
  const location = responses[0]?.headers().location ?? "";
  expect(responses[1]?.headers().location).toBe(location);
  const id = new URL(location).pathname.split("/").at(-1) ?? "";
  const state = await fixture.state();
  expect(state).toMatchObject({ intents: [{ id, amount: "10", status: "pending" }] });

  const returned = "/rice/return?" + new URLSearchParams({ rice_order_id: id, status: "succeeded", transaction_id: "example" });
  await open(page, returned);
  await expect(page.getByText("正在等待稻米付款确认。", { exact: true })).toBeVisible();
  expect(await fixture.state()).toEqual(state);
  expect((await page.request.get(returned + "&rice_order_id=" + id)).status()).toBe(422);

  await fixture.signIn(page.request, "buyer-b");
  expect((await page.request.get("/api/rice/quote?orderId=" + orderId)).status()).toBe(404);
  expect((await page.request.post("/api/rice/intents", { data, maxRedirects: 0 })).status()).toBe(404);
  expect((await page.request.get(location)).status()).toBe(404);
});

test("the Rice payment form, mock cashier and return are accessible", async ({ page, seed }, info) => {
  const fixture = await seed();
  const errors = pageErrors(page);
  await fixture.signIn(page.request, "buyer-a");
  await open(page, "/cn/pay?orderId=" + fixture.id("order"));
  await page.getByRole("button", { name: "用稻米购买", exact: true }).click();
  await checkPage(page, info, errors);

  await page.getByRole("checkbox", { name: "我了解稻米支付的订单退款由人工处理", exact: true }).check();
  await page.getByRole("button", { name: "立即支付", exact: true }).click();
  await expect(page.getByRole("heading", { name: "稻米积分支付", exact: true })).toBeVisible();
  await checkPage(page, info, errors);

  await fixture.control({ fault: { adapter: "rice-points", mode: "succeeded" } });
  await page.getByRole("link", { name: "返回应用", exact: true }).click();
  await expect(page.getByRole("heading", { name: "稻米付款已确认", exact: true })).toBeVisible();
  await checkPage(page, info, errors);
});
