import { type Locator, type Page, expect, test } from "@playwright/test";
import { open, acceptance } from "../support/acceptance";
import { checkPage, pageErrors } from "../support/assertions";
import { delivered } from "../support/delivered";

const hero = "/eu?fx=on";
const product = "/eu/products/sample-scarf";
const fxPath = (url: string) => /\/fx\/|\/visual-fx(?:[/.\-_]|$)/.test(new URL(url).pathname);
async function canvasPixels(canvas: Locator) {
  return canvas.evaluate((node) => {
    const source = node as HTMLCanvasElement;
    const copy = document.createElement("canvas");
    copy.width = 32;
    copy.height = 32;
    const context = copy.getContext("2d");
    if (!context) throw new Error("Could not sample hero canvas");
    context.drawImage(source, 0, 0, copy.width, copy.height);
    return [...context.getImageData(0, 0, copy.width, copy.height).data];
  });
}
function indigoPixels(pixels: number[]) {
  let count = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    if ((pixels[index + 3] ?? 0) > 10 && (pixels[index + 2] ?? 0) > (pixels[index] ?? 0) + 8) count++;
  }
  return count;
}
function pixelDelta(base: number[], other: number[]) {
  return other.reduce((sum, value, index) => sum + Math.abs(value - (base[index] ?? 0)), 0);
}
function scripts(html: string) {
  return [...html.matchAll(/<(?:script|link)\b[^>]*>/g)]
    .map(([tag]) => /<script\b/.test(tag) ? tag.match(/\bsrc="([^"]+)"/)?.[1]
      : /\b(?:as="script"|rel="modulepreload")/.test(tag) ? tag.match(/\bhref="([^"]+)"/)?.[1] : undefined)
    .filter((source): source is string => !!source).sort();
}
async function viewerState(viewer: Locator) {
  return viewer.evaluate((element) => {
    const model = element as HTMLElement & {
      getCameraOrbit(): { theta: number; phi: number; radius: number };
      variantName: string;
    };
    return { ...model.getCameraOrbit(), variant: model.variantName };
  });
}
async function disableWebGL(page: Page) {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, type: string, ...options: unknown[]) {
        return /^webgl/i.test(type) ? null : Reflect.apply(original, this, [type, ...options]);
      },
    });
  });
}

acceptance("visual-fx", () => {
  test("visual-fx:degradation", async ({ page }, info) => {
    const errors = pageErrors(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/eu?fx=off");
    await expect(page.getByRole("img", { name: /indigo/i }).first()).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
    await checkPage(page, info, errors);
  });

  test("visual-fx:hero-dye-and-fade", async ({ page, isMobile }, info) => {
    const errors = pageErrors(page);
    await open(page, hero);
    const canvas = page.getByRole("img", { name: "Interactive indigo dye", exact: true });
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    if (!box) throw new Error("Missing dye canvas dimensions");
    const baseline = await canvasPixels(canvas);
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    if (isMobile) {
      await page.touchscreen.tap(center.x, center.y);
    } else {
      await page.mouse.move(center.x - 15, center.y);
      await page.mouse.move(center.x + 15, center.y, { steps: 8 });
    }
    await expect.poll(async () => indigoPixels(await canvasPixels(canvas))).toBeGreaterThan(indigoPixels(baseline));
    expect(pixelDelta(baseline, await canvasPixels(canvas))).toBeGreaterThan(100);
    await page.mouse.move(0, 0);
    await expect.poll(async () => pixelDelta(baseline, await canvasPixels(canvas)), { timeout: 8000 }).toBeLessThan(100);
    await checkPage(page, info, errors);
  });

  test("visual-fx:automatic-degradation", async ({ page }, info) => {
    const errors = pageErrors(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, hero);
    await expect(page.getByRole("img", { name: "Example indigo textile", exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: "Interactive indigo dye", exact: true })).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "hardwareConcurrency", { value: 1 });
      Object.defineProperty(navigator, "deviceMemory", { value: 1 });
    });
    await open(page, "/eu");
    await expect(page.getByRole("img", { name: "Example indigo textile", exact: true })).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
    await checkPage(page, info, errors);
  });

  test("visual-fx:product-viewer", async ({ page, browser }, info) => {
    const errors = pageErrors(page);
    await open(page, product + "?fx=on");
    await page.getByRole("button", { name: "View in 3D", exact: true }).click();
    const viewer = page.getByRole("img", { name: "3D product viewer", exact: true });
    await expect(viewer).toBeVisible();
    const box = await viewer.boundingBox();
    if (!box) throw new Error("Missing product viewer dimensions");
    const initial = await viewerState(viewer);
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.move(center.x + 30, center.y + 15, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await viewerState(viewer)).theta).not.toBe(initial.theta);
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    await expect.poll(async () => (await viewerState(viewer)).radius).toBeLessThan(initial.radius);
    await page.getByRole("combobox", { name: "Pattern", exact: true }).selectOption("waves");
    await expect.poll(async () => (await viewerState(viewer)).variant).toBe("waves");
    await checkPage(page, info, errors);
    const fallback = await browser.newContext();
    try {
      const noWebGL = await fallback.newPage();
      await disableWebGL(noWebGL);
      await open(noWebGL, product + "?fx=on");
      await expect(noWebGL.getByRole("img", { name: "Static product image", exact: true })).toBeVisible();
      await expect(noWebGL.getByRole("img", { name: "3D product viewer", exact: true })).toHaveCount(0);
    } finally {
      await fallback.close();
    }
  });

  test("visual-fx:checkout-exclusion", async ({ page }, info) => {
    const errors = pageErrors(page);
    const effects: string[] = [];
    page.on("request", (request) => { if (fxPath(request.url())) effects.push(new URL(request.url()).pathname); });
    const checkoutPaths = [["/eu/customize", "customize"], ["/eu/checkout", "checkout"], ["/eu/pay", "payments"]] as const;
    for (const [path, module] of checkoutPaths) {
      const route = await page.goto(path + "?fx=on");
      expect(delivered(module) ? [200] : [200, 404]).toContain(route?.status());
      await expect(page.getByRole("main")).toBeVisible();
      await expect(page.getByRole("img", { name: /interactive indigo dye|3d product viewer/i })).toHaveCount(0);
      await checkPage(page, info, errors);
    }
    expect(effects).toEqual([]);
  });

  test("visual-fx:critical-script-budget", async ({ request, page }, info) => {
    const disabled = await request.get("/eu?fx=off");
    const enabled = await request.get(hero);
    expect(disabled.status()).toBe(200);
    expect(enabled.status()).toBe(200);
    const baseline = scripts(await disabled.text());
    expect(baseline.length).toBeGreaterThan(0);
    expect(scripts(await enabled.text())).toEqual(baseline);
    const resources = new Map<string, number>();
    const downloads: Promise<void>[] = [];
    page.on("response", (response) => {
      if (fxPath(response.url())) {
        downloads.push(response.body().then((body) => { resources.set(new URL(response.url()).pathname, body.length); }));
      }
    });
    await open(page, hero);
    await expect(page.getByRole("img", { name: "Interactive indigo dye", exact: true })).toBeVisible();
    await open(page, product + "?fx=on");
    await page.getByRole("button", { name: "View in 3D", exact: true }).click();
    await expect(page.getByRole("img", { name: "3D product viewer", exact: true })).toBeVisible();
    await Promise.all(downloads);
    expect(resources.size).toBeGreaterThan(0);
    expect([...resources.values()].reduce((sum, size) => sum + size, 0)).toBeLessThanOrEqual(1_500_000);
    await info.attach("fx-resources", { body: JSON.stringify([...resources]), contentType: "application/json" });
  });
});
