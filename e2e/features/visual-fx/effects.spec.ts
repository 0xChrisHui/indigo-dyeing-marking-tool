import { expect, test, type Page } from "@playwright/test";
import { open } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";

const product = "/eu/products/sample-scarf";
const model = /\/fx\/indigo-cloth\.glb$/;

function modelRequests(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (model.test(request.url())) requests.push(request.url());
  });
  return requests;
}

test("loads the cloth on request and returns to the swatch on a failed download", async ({ page }, info) => {
  const errors = pageErrors(page);
  const requests = modelRequests(page);
  await page.route(model, (route) => route.abort());
  await open(page, product);
  const swatch = page.getByRole("img", { name: "Static product image", exact: true });
  const launch = page.getByRole("button", { name: "View in 3D", exact: true });
  await expect(swatch).toBeVisible();
  await expect(launch).toBeVisible();
  expect(requests).toEqual([]);

  await launch.click();
  await expect.poll(() => requests.length).toBe(1);
  await expect(launch).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(page.getByRole("img", { name: "3D product viewer", exact: true })).toHaveCount(0);
  await expect(swatch).toBeVisible();
  await checkPage(page, info, errors);
});

test("keeps the static swatch when the model download stalls", async ({ page }) => {
  const errors = pageErrors(page);
  const requests = modelRequests(page);
  let releaseDownload: () => void = () => {};
  const stalled = new Promise<void>((resolve) => { releaseDownload = resolve; });
  await page.route(model, async (route) => {
    await stalled;
    await route.abort();
  });

  try {
    await open(page, product);
    await page.getByRole("button", { name: "View in 3D", exact: true }).click();
    await expect.poll(() => requests.length).toBe(1);
    await expect(page.getByRole("status")).toHaveCount(0, { timeout: 12_000 });
    await expect(page.getByRole("img", { name: "Static product image", exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: "3D product viewer", exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    releaseDownload();
    await page.unrouteAll({ behavior: "wait" });
  }
});

test("respects data-saving mode and the explicit product opt-out", async ({ page }) => {
  const requests = modelRequests(page);
  await open(page, product + "?fx=off");
  await expect(page.getByRole("img", { name: "Static product image", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "View in 3D", exact: true })).toHaveCount(0);

  await page.addInitScript(() => {
    const connection = new EventTarget();
    Object.defineProperty(connection, "saveData", { value: true });
    Object.defineProperty(navigator, "connection", { value: connection });
  });
  await open(page, product + "?fx=on");
  await expect(page.getByRole("img", { name: "Static product image", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "View in 3D", exact: true })).toHaveCount(0);
  await open(page, "/eu?fx=on");
  await expect(page.getByRole("img", { name: "Example indigo textile", exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Interactive indigo dye", exact: true })).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("restores the static hero when the primary color is invalid", async ({ page }) => {
  const errors = pageErrors(page);
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const root = document.documentElement;
      root.style.setProperty("--primary", "invalid");
      const observer = new MutationObserver(() => {
        if (!document.querySelector('canvas[aria-label="Interactive indigo dye"]')) return;
        root.dataset.dyeMounted = "true";
        observer.disconnect();
      });
      observer.observe(root, { childList: true, subtree: true });
    }, { once: true });
  });
  await open(page, "/eu?fx=on");
  await expect(page.locator("html")).toHaveAttribute("data-dye-mounted", "true");
  await expect(page.getByRole("img", { name: "Interactive indigo dye", exact: true })).toHaveCount(0);
  await expect(page.getByRole("img", { name: "Example indigo textile", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("keeps the preview controls usable in both RTL orientations", async ({ page }, info) => {
  const errors = pageErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/me/products/sample-scarf?fx=on");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.getByRole("button", { name: "View in 3D", exact: true }).click();
  await expect(page.getByRole("img", { name: "3D product viewer", exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "Pattern", exact: true }).selectOption("waves");
  await checkPage(page, info, errors);

  await page.setViewportSize({ width: 844, height: 390 });
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await checkPage(page, info, errors);
});
