import { expect, test, type Page } from "@playwright/test";
import { open } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";
import { prepareSubmission, startGuestCheckout } from "./guest-checkout";

async function visitLookup(page: Page, href: string) {
  // Keep the bearer token out of assertion errors.
  const response = await page.goto(href).catch(() => null);
  expect(response?.status(), "Open the one-time lookup page").toBe(200);
}

test("a guest can retrieve their order confirmation link and redeem it in a fresh browser", async ({ page, browser, baseURL }, info) => {
  const errors = pageErrors(page);
  const shippingOnly = await page.request.get("/api/shipping/quote?region=us&country=US&category=scarf&quantity=1");
  expect(shippingOnly.ok()).toBe(true);
  expect(await shippingOnly.json()).not.toHaveProperty("quoteToken");
  await startGuestCheckout(page);
  const response = page.waitForResponse((result) =>
    result.request().method() === "POST" && new URL(result.url()).pathname === "/api/orders");
  await (await prepareSubmission(page)).click();
  expect((await response).status()).toBe(201);
  await expect(page.getByRole("heading", { name: "Order status", exact: true })).toBeVisible({ timeout: 20_000 });
  await checkPage(page, info, errors);
  const link = page.getByRole("link", { name: "One-time order lookup link", exact: true });
  await expect(link).toBeVisible();
  const href = await link.getAttribute("href") ?? "";
  expect(/^\/us\/orders\/lookup\?token=/.test(href)).toBe(true);

  const { hasTouch, isMobile, storageState, viewport } = info.project.use;
  const reader = await browser.newContext({ baseURL, hasTouch, isMobile, storageState, viewport });
  try {
    const visitor = await reader.newPage();
    const orderPath = new URL(page.url()).pathname;
    await open(visitor, orderPath);
    await expect(visitor.getByRole("heading", { name: "Order not found", exact: true })).toBeVisible();

    await visitLookup(visitor, href);
    await visitor.getByRole("button", { name: "Look up order", exact: true }).click();
    await expect(visitor).toHaveURL(new URL(orderPath, baseURL).href);
    await expect(visitor.getByRole("heading", { name: "Order status", exact: true })).toBeVisible();
    await expect(visitor.getByRole("link", { name: "One-time order lookup link", exact: true })).toHaveCount(0);
    await visitLookup(visitor, href);
    await expect(visitor.getByRole("heading", { name: "Order not found", exact: true })).toBeVisible();
  } finally {
    await reader.close();
  }
});
