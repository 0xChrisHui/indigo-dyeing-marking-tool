import { expect, test } from "@playwright/test";
import { createGuestPreview, prepareSubmission, startGuestCheckout } from "./guest-checkout";

test("reloading after a lost order response recovers the cart even when quoting fails", async ({ page, request }) => {
  await startGuestCheckout(page);
  let committedId: string | undefined;
  let cartId: string | undefined;
  await page.route("**/api/orders", async (route) => {
    const committed = await route.fetch({ maxRetries: 0 });
    expect(committed.status()).toBe(201);
    committedId = (await committed.json()).id;
    cartId = route.request().postDataJSON().cartId;
    await route.abort("failed");
  }, { times: 1 });

  await (await prepareSubmission(page)).click();
  await expect(page.getByRole("alert").filter({ hasText: "Please try again." })).toBeVisible();
  expect(committedId).toBeTruthy();
  expect(cartId).toBeTruthy();
  await page.route("**/api/shipping/quote?**", (route) => route.abort("failed"));
  await page.reload();
  await expect(page).toHaveURL(new RegExp("/us/orders/" + committedId + "$"), { timeout: 20_000 });
  await createGuestPreview(request);
  const otherBuyer = await request.get("/api/orders", { params: { cartId: cartId ?? "" } });
  expect(otherBuyer.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Order status", exact: true })).toBeVisible({ timeout: 20_000 });
});
