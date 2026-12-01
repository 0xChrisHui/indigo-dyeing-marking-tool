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

test("keeps the dye canvas behind the page so the hero and links stay usable", async ({ page, isMobile }) => {
  const errors = pageErrors(page);
  await open(page, "/eu?fx=on");
  const canvas = page.getByRole("img", { name: "Interactive indigo dye", exact: true });
  const hero = page.getByRole("img", { name: "Example indigo textile", exact: true });
  await expect(canvas).toBeVisible();
  await expect(hero).toBeVisible();
  await expect(canvas).toHaveCSS("position", "fixed");
  await expect(canvas).toHaveCSS("pointer-events", "none");
  expect(await canvas.evaluate((node) => Number(getComputedStyle(node).zIndex))).toBeLessThan(0);
  const [view, box] = [page.viewportSize(), await canvas.boundingBox()];
  expect(box).toMatchObject({ x: 0, y: 0, width: view?.width, height: view?.height });

  // A stroke across the hero image still leaves ink on the canvas, and the hero keeps receiving the pointer.
  const target = await hero.boundingBox();
  if (!target) throw new Error("Missing hero dimensions");
  const center = { x: target.x + target.width / 2, y: target.y + Math.min(target.height / 2, 200) };
  if (isMobile) {
    await page.touchscreen.tap(center.x, center.y);
  } else {
    await page.mouse.move(center.x - 40, center.y);
    await page.mouse.move(center.x + 40, center.y, { steps: 10 });
  }
  await expect.poll(() => canvas.evaluate((node) => {
    const source = node as HTMLCanvasElement;
    const context = source.getContext("2d");
    if (!context) return 0;
    const data = context.getImageData(0, 0, source.width, source.height).data;
    let inked = 0;
    for (let index = 3; index < data.length; index += 4) if ((data[index] ?? 0) > 10) inked++;
    return inked;
  })).toBeGreaterThan(0);
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x ?? 0, y ?? 0)?.tagName, [center.x, center.y])).toBe("IMG");
  await expect(hero).toBeVisible();
  expect(errors).toEqual([]);
});

test("shows the static linen below the dye canvas and drops it only for the explicit opt-out", async ({ page }) => {
  const errors = pageErrors(page);
  await open(page, "/eu?fx=on");
  const cloth = page.locator(".fx-cloth");
  await expect(cloth).toHaveCount(1);
  await expect(cloth).toHaveCSS("pointer-events", "none");
  await expect(page.getByRole("img", { name: "Interactive indigo dye", exact: true })).toBeVisible();
  const layers = await page.evaluate(() => ({
    cloth: Number(getComputedStyle(document.querySelector(".fx-cloth") as Element).zIndex),
    dye: Number(getComputedStyle(document.querySelector("canvas.fx-dye") as Element).zIndex),
  }));
  expect(layers.cloth).toBeLessThan(layers.dye);
  expect(layers.dye).toBeLessThan(0);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/eu?fx=on");
  await expect(page.getByRole("img", { name: "Example indigo textile", exact: true })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.locator(".fx-cloth")).toHaveCount(1);

  await open(page, "/eu?fx=off");
  await expect(page.locator(".fx-cloth")).toHaveCount(0);
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(errors).toEqual([]);
});
