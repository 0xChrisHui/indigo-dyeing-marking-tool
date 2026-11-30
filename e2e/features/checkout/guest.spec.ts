import { expect, test } from "@playwright/test";
import { open } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";
import { prepareSubmission, startGuestCheckout } from "./guest-checkout";

test("a guest can retrieve their order confirmation link and redeem it in a fresh browser", async ({ page, browser, baseURL }, info) => {
  const errors = pageErrors(page);
  await startGuestCheckout(page);
  const response = page.waitForResponse((result) =>
    result.request().method() === "POST" && new URL(result.url()).pathname === "/api/orders");
  await (await prepareSubmission(page)).click();
  expect((await response).status()).toBe(201);
  await expect(page.getByRole("heading", { name: "Order status", exact: true })).toBeVisible({ timeout: 20_000 });
  await checkPage(page, info, errors);
  const link = page.getByRole("link", { name: "One-time order lookup link", exact: true });
  await expect(link).toBeVisible();
  const href = await link.getAttribute("href");
  expect(href).toMatch(/^\/us\/orders\/lookup\?token=/);

  const reader = await browser.newContext({ baseURL, storageState: info.project.use.storageState });
  try {
    const visitor = await reader.newPage();
    const orderPath = new URL(page.url()).pathname;
    await open(visitor, orderPath);
    await expect(visitor.getByRole("heading", { name: "Order not found", exact: true })).toBeVisible();

    await open(visitor, href ?? "");
    await visitor.getByRole("button", { name: "Look up order", exact: true }).click();
    await expect(visitor).toHaveURL(new URL(orderPath, baseURL).href);
    await expect(visitor.getByRole("heading", { name: "Order status", exact: true })).toBeVisible();
    await expect(visitor.getByRole("link", { name: "One-time order lookup link", exact: true })).toHaveCount(0);
    await open(visitor, href ?? "");
    await expect(visitor.getByRole("heading", { name: "Order not found", exact: true })).toBeVisible();
  } finally {
    await reader.close();
  }
});
