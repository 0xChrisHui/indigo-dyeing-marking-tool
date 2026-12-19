import { expect } from "@playwright/test";
import { moduleTest } from "../../support/acceptance";

const test = moduleTest("payments");

test("a cross-site return re-enters the buyer's existing Strict-cookie session", async ({ page, seed, baseURL }) => {
  const fixture = await seed({ region: "us", orderAmount: 3200 });
  await fixture.signIn(page.request, "buyer-a");
  const orderId = fixture.id("order");
  const landing = new URL("/us/pay/return?orderId=" + orderId, baseURL).href;
  const payment = new URL("/us/pay?orderId=" + orderId, baseURL).href;
  const cookieName = "indigo_order_" + orderId;
  const cookies = await page.context().cookies(landing);
  expect(cookies.some((cookie) => cookie.name === cookieName && cookie.sameSite === "Strict")).toBe(true);
  await page.route("https://return-source.example.invalid/**", (route) => route.fulfill({
    contentType: "text/html",
    body: `<a href="${landing}">Return to merchant</a>`,
  }));
  await page.goto("https://return-source.example.invalid/");
  const landRequest = page.waitForRequest((candidate) => candidate.url() === landing && candidate.isNavigationRequest());
  const payRequest = page.waitForRequest((candidate) => candidate.url() === payment && candidate.isNavigationRequest());
  await page.getByRole("link", { name: "Return to merchant" }).click();
  const first = await landRequest;
  const carriesBuyer = (await first.headerValue("cookie") ?? "").includes(cookieName + "=");
  expect(carriesBuyer).toBe(false);
  const second = await payRequest;
  expect((await second.headerValue("cookie") ?? "").includes(cookieName + "=")).toBe(true);
  await expect(page).toHaveURL(payment);
  await expect(page.getByText("USD 32.00")).toBeVisible();
  await expect(page.getByRole("button", { name: "Credit or debit card", exact: true })).toBeVisible();
});

test("the return landing rejects an invalid order identifier", async ({ page }) => {
  expect((await page.goto("/us/pay/return?orderId=bad"))?.status()).toBe(404);
});
