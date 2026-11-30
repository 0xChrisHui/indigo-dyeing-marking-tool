import { expect, test } from "@playwright/test";
import { prepareSubmission, startGuestCheckout } from "./guest-checkout";

test("reloading after a lost order response retries the same cart", async ({ page }) => {
  await startGuestCheckout(page);
  let committedId: string | undefined;
  await page.route("**/api/orders", async (route) => {
    const committed = await route.fetch({ maxRetries: 0 });
    expect(committed.status()).toBe(201);
    committedId = (await committed.json()).id;
    await route.abort("failed");
  }, { times: 1 });

  await (await prepareSubmission(page)).click();
  await expect(page.getByRole("alert").filter({ hasText: "Please try again." })).toBeVisible();
  expect(committedId).toBeTruthy();
  await page.reload();
  const response = page.waitForResponse((result) =>
    result.request().method() === "POST" && new URL(result.url()).pathname === "/api/orders");
  await (await prepareSubmission(page)).click();
  const retry = await response;
  expect(retry.status()).toBe(200);
  expect((await retry.json()).id).toBe(committedId);
  await expect(page.getByRole("heading", { name: "Order status", exact: true })).toBeVisible({ timeout: 20_000 });
});
