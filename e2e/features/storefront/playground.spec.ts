import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { checkPage, pageErrors } from "../../support/assertions";
import { open } from "../../support/acceptance";
import { assetRegionFor, gallerySplit, playgroundEntries } from "../../../src/features/storefront/playground-data";

type Messages = {
  galleryTitle: string;
  galleryImage: string;
  galleryMotifs: Record<string, string>;
  playground: Record<string, string | Record<string, string>> & { errors: Record<string, string>; sourceAlt: string; indigoAlt: string };
};
const messagesFor = (locale: string): Messages =>
  JSON.parse(readFileSync(`src/features/storefront/messages/${locale}.json`, "utf8"));

const regions = [
  { region: "cn", locale: "zh", currency: "CNY", amount: 100, upload: false },
  { region: "us", locale: "en", currency: "USD", amount: 15, upload: true },
  { region: "eu", locale: "en", currency: "EUR", amount: 15, upload: true },
  { region: "latam", locale: "es", currency: "USD", amount: 15, upload: true },
  { region: "me", locale: "ar", currency: "USD", amount: 15, upload: true },
  { region: "global", locale: "en", currency: "USD", amount: 15, upload: true },
] as const;

const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const previewId = "5b1f0c1e-6d3a-4f35-9a52-0a4d9c2f7e11";
const uploadId = "0d6c0e0a-3f4e-4c0a-8d66-5f3f0b1c2a77";
const imageRoute = `/api/customize/previews/${previewId}`;

function watch(page: Page) {
  const errors = pageErrors(page);
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  return errors;
}

function playground(page: Page, locale: string) {
  return page.getByRole("region", { name: messagesFor(locale).playground.title as string, exact: true });
}

const tiles = (page: Page, locale: string) =>
  playground(page, locale).getByRole("group", { name: messagesFor(locale).playground.group as string }).getByRole("button");

// Plays the customize API: upload intent (mock transport), preview creation and polling.
type Script = { polls: Array<{ state: string; attempts: number }>; create?: { status: number; body?: unknown }; retryPolls?: Array<{ state: string; attempts: number }> };
async function mockApi(page: Page, script: Script) {
  const calls = { intent: 0, create: 0, poll: 0, retry: 0 };
  let polls = script.polls;
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const preview = (entry: { state: string; attempts: number }) => ({
    uploadId,
    preview: { id: previewId, state: entry.state, attempts: entry.attempts, imageRoute: entry.state === "ready" ? imageRoute : undefined },
  });
  await page.route("**/api/customize/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === "/api/customize/uploads/intent") {
      calls.intent += 1;
      return json(route, { id: uploadId, state: "intent", mode: "mock", received: [] });
    }
    if (path === `/api/customize/uploads/${uploadId}/chunk`) {
      return route.fulfill({ status: 204, headers: { "X-Customize-Upload": "ready" } });
    }
    if (path === `/api/customize/uploads/${uploadId}/complete`) return route.fulfill({ status: 204 });
    if (path === imageRoute) return route.fulfill({ status: 200, contentType: "image/png", body: pixel });
    if (path === "/api/customize/previews") {
      if (request.method() === "POST") {
        calls.create += 1;
        if (script.create && script.create.status !== 200) return json(route, script.create.body ?? {}, script.create.status);
        return json(route, preview({ state: "pending", attempts: 0 }));
      }
      if (request.method() === "PATCH") {
        calls.retry += 1;
        polls = script.retryPolls ?? [{ state: "ready", attempts: 2 }];
        return json(route, preview({ state: "pending", attempts: 1 }));
      }
      calls.poll += 1;
      const next = polls.length > 1 ? polls.shift() : polls[0];
      return json(route, next ? preview(next) : { uploadId: null });
    }
    return route.fulfill({ status: 404 });
  });
  return calls;
}

async function pick(page: Page, name = "design.png", mimeType = "image/png", buffer: Buffer = pixel) {
  const input = page.locator('input[type="file"]');
  // page.goto resolves on load, before React has hydrated. A change event fired before the handler is attached is
  // lost, so wait until React has put its props on the input.
  await expect.poll(() => input.evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactProps$")))).toBe(true);
  await input.setInputFiles({ name, mimeType, buffer });
}

for (const { region, locale, currency, amount, upload } of regions) {
  test(`${region}: picking a tile switches the stage, marks it selected and shows the regional price`, async ({ page }) => {
    const errors = watch(page);
    const messages = messagesFor(locale);
    const price = new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount);
    await open(page, `/${region}`);
    const section = playground(page, locale);
    const buttons = tiles(page, locale);
    await expect(buttons).toHaveCount(6);
    const assets = assetRegionFor(region);
    const entries = playgroundEntries[assets];
    const pathOf = async (img: Locator) => {
      const source = new URL((await img.getAttribute("src")) ?? "", page.url());
      return new URL(source.searchParams.get("url") ?? source.pathname, page.url()).pathname;
    };
    const motifOf = (id: string) => messages.galleryMotifs[id] ?? "";
    const sourceAlt = (id: string) => messages.playground.sourceAlt.replace("{motif}", motifOf(id));
    const indigoAlt = (id: string) => messages.playground.indigoAlt.replace("{motif}", motifOf(id));
    // The tiles show the original source images.
    for (const [index, entry] of entries.entries()) {
      const tile = buttons.nth(index);
      await expect(tile).toHaveAccessibleName(sourceAlt(entry.id));
      expect(await pathOf(tile.getByRole("img"))).toBe(`/playground/${assets}/${entry.id}-source.webp`);
      await expect(tile.getByRole("img")).toHaveAttribute("loading", "lazy");
    }

    // The first entry is selected and priced; the stage shows its plain indigo picture, with a credit line.
    const first = entries[0]!;
    await expect(buttons.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect(section.getByText(price, { exact: true })).toBeVisible();
    const stage = section.getByRole("img", { name: indigoAlt(first.id) });
    await expect(stage).toHaveCount(1);
    await expect(stage).toHaveAttribute("fetchpriority", "high");
    await expect(stage).toHaveAttribute("loading", "eager");
    expect(await pathOf(stage)).toBe(`/playground/${assets}/${first.id}-indigo.webp`);
    if (region === "cn") expect(first.id).toBe("cn-naiwa");
    await expect(section.locator(".pg-name")).toHaveText(motifOf(first.id));

    await buttons.nth(2).click();
    await expect(buttons.nth(2)).toHaveAttribute("aria-pressed", "true");
    await expect(buttons.nth(0)).toHaveAttribute("aria-pressed", "false");
    const third = entries[2]!;
    await expect(section.locator(".pg-name")).toHaveText(motifOf(third.id));
    const visibleStage = section.locator('.pg-layer[data-active="true"] img');
    await expect(visibleStage).toHaveAccessibleName(indigoAlt(third.id));
    expect(await pathOf(visibleStage)).toBe(`/playground/${assets}/${third.id}-indigo.webp`);
    // The credit line names the author and the license, and links to the source page when there is one.
    const credit = section.locator(".pg-credit");
    await expect(credit).toContainText(third.credit);
    await expect(credit).toContainText(third.license === "unknown" ? messages.playground.licenseUnknown as string
      : third.license === "public-domain" ? messages.playground.licensePublic as string : third.license);
    if (third.url) await expect(credit.getByRole("link")).toHaveAttribute("rel", "noopener noreferrer");
    if (third.url) await expect(credit.getByRole("link")).toHaveAttribute("href", third.url);
    await expect(section.getByText(price, { exact: true })).toBeVisible();
    await expect(section.getByText(messages.playground.disclaimer as string, { exact: true })).toBeVisible();

    const upload5 = buttons.nth(5);
    if (upload) {
      await expect(upload5).toHaveAccessibleName(messages.playground.upload as string);
      await expect(upload5).not.toHaveAttribute("aria-disabled", "true");
    } else {
      await expect(upload5).toHaveAttribute("aria-disabled", "true");
      await expect(upload5).toContainText(messages.playground.uploadSoon as string);
    }
    await expect(section.getByRole("link", { name: messages.playground.full as string, exact: true }))
      .toHaveAttribute("href", `/${region}/customize`);
    expect(errors).toEqual([]);
  });
}

test("the home gallery keeps five pieces and the Playground holds the other five", async ({ page }) => {
  for (const { region, locale } of regions) {
    await open(page, `/${region}`);
    const gallery = page.getByRole("region", { name: messagesFor(locale).galleryTitle, exact: true });
    const assets = assetRegionFor(region);
    const split = gallerySplit[assets];
    const shown: string[] = [];
    for (const photo of await gallery.getByRole("img").all()) {
      const source = new URL((await photo.getAttribute("src")) ?? "", page.url());
      shown.push(new URL(source.searchParams.get("url") ?? source.pathname, page.url()).pathname);
    }
    expect(shown).toEqual(split.home.map((code) => `/gallery/${assets}/${code}.webp`));
    expect(new Set([...split.home, ...split.playground]).size).toBe(10);
  }
});

test("cn: the Playground opens on the Naiwa frog, and the dragon cn-03 is back on the home gallery and /products", async ({ page }) => {
  await open(page, "/cn");
  const section = playground(page, "zh");
  await expect(section.locator(".pg-name")).toHaveText("奶蛙");
  await expect(tiles(page, "zh").nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(tiles(page, "zh").nth(0)).toHaveAccessibleName("原始素材：奶蛙");
  await expect(section.getByRole("img", { name: "蓝染效果示意：奶蛙", exact: true })).toBeVisible();
  await expect(section.locator(".pg-credit")).toContainText("许可待核对");
  for (const path of ["/cn", "/cn/products"]) {
    await open(page, path);
    const gallery = page.getByRole("region", { name: "地区蓝染图库", exact: true });
    await expect(gallery.getByRole("img", { name: "蓝染布上的盘龙纹样", exact: true })).toBeVisible();
    await expect(gallery.getByRole("img", { name: /奶蛙/ })).toHaveCount(0);
  }
});

test("cn: the upload tile explains that uploads are not open yet and never calls the API", async ({ page }) => {
  const errors = watch(page);
  const calls: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/api/customize")) calls.push(request.url()); });
  await open(page, "/cn");
  const messages = messagesFor("zh");
  const upload = tiles(page, "zh").nth(5);
  await expect(upload).toHaveAttribute("aria-disabled", "true");
  // aria-disabled keeps the tile focusable and clickable on purpose (it explains why); Playwright treats it as disabled.
  await upload.click({ force: true });
  await expect(upload).toHaveAttribute("aria-pressed", "true");
  await expect(playground(page, "zh").getByRole("status").filter({ hasText: messages.playground.unavailable as string })).toBeVisible();
  await expect(playground(page, "zh").getByRole("link", { name: messages.playground.full as string }).last())
    .toHaveAttribute("href", "/cn/customize");
  expect(calls).toEqual([]);
  expect(errors).toEqual([]);
});

test("keyboard: tiles are reachable with Tab, Enter selects, arrows move focus in reading order", async ({ page }) => {
  await open(page, "/us");
  const buttons = tiles(page, "en");
  await buttons.nth(0).focus();
  await page.keyboard.press("ArrowDown");
  await expect(buttons.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(buttons.nth(1)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowRight");
  await expect(buttons.nth(2)).toBeFocused();
  await page.keyboard.press("End");
  await expect(buttons.nth(5)).toBeFocused();
  await page.keyboard.press("Home");
  await expect(buttons.nth(0)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(buttons.nth(1)).toBeFocused();
  for (const tile of await buttons.all()) {
    const box = await tile.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  }
});

test("keyboard arrows follow the reading direction in Arabic", async ({ page }) => {
  await open(page, "/me");
  const buttons = tiles(page, "ar");
  await buttons.nth(1).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(buttons.nth(2)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(buttons.nth(1)).toBeFocused();
});

test("layout: the upload tile is the last slot, in the inline-end block-end corner", async ({ page }, info) => {
  for (const { region, locale } of [{ region: "us", locale: "en" }, { region: "me", locale: "ar" }]) {
    await open(page, `/${region}`);
    const rtl = locale === "ar";
    await expect(page.locator("html")).toHaveAttribute("dir", rtl ? "rtl" : "ltr");
    const section = playground(page, locale);
    await section.scrollIntoViewIfNeeded();
    const buttons = tiles(page, locale);
    const boxes = await Promise.all((await buttons.all()).map((tile) => tile.boundingBox()));
    const [first, , , fourth, fifth, upload] = boxes;
    if (!first || !fourth || !fifth || !upload) throw new Error("Expected six tile boxes");
    const stage = await section.locator(".pg-frame").boundingBox();
    if (!stage) throw new Error("Expected the stage");
    if (info.project.name === "desktop") {
      // Three tiles on each side of the stage; the upload tile ends the second column, bottom row.
      const startSide = rtl ? upload.x > stage.x : upload.x < stage.x;
      expect(startSide).toBe(false);
      expect(fourth.x).toBeCloseTo(upload.x, 0);
      expect(upload.y).toBeGreaterThan(fifth.y);
      expect(first.x).not.toBeCloseTo(upload.x, 0);
      expect(stage.y + stage.height).toBeLessThanOrEqual(upload.y + upload.height + 1);
    } else {
      // Stage on top, then a 3 x 2 grid whose last cell is the upload tile.
      expect(stage.y).toBeLessThan(first.y);
      expect(upload.y).toBeGreaterThan(first.y);
      expect(upload.y).toBeCloseTo(fifth.y, 0);
      if (rtl) expect(upload.x).toBeLessThan(fifth.x);
      else expect(upload.x).toBeGreaterThan(fifth.x);
    }
  }
});

test("the stage cross-fades to the picked sample and honours reduced motion", async ({ page }) => {
  await open(page, "/us");
  const section = playground(page, "en");
  const layers = section.locator(".pg-layer");
  await expect(layers.nth(0)).toHaveAttribute("data-active", "true");
  await tiles(page, "en").nth(3).click();
  await expect(layers.nth(3)).toHaveAttribute("data-active", "true");
  await expect(layers.nth(0)).toHaveAttribute("data-active", "false");
  await expect(layers.nth(3)).toHaveCSS("opacity", "1");
  await expect(layers.nth(0)).toHaveCSS("opacity", "0");
  await expect(section.locator(".pg-sheen")).toHaveCSS("animation-name", "pg-sheen");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await tiles(page, "en").nth(1).click();
  await expect(layers.nth(1)).toHaveCSS("transition-duration", "0s");
  await expect(layers.nth(1)).toHaveCSS("opacity", "1");
  await expect(section.locator(".pg-sheen")).toHaveCSS("display", "none");
});

test("upload: pending then ready shows a status, the generated picture and the price", async ({ page }) => {
  const errors = watch(page);
  const calls = await mockApi(page, { polls: [{ state: "pending", attempts: 0 }, { state: "ready", attempts: 1 }] });
  await open(page, "/us");
  const section = playground(page, "en");
  await expect(page.locator('input[type="file"]')).toHaveAttribute("accept", "image/jpeg,image/png,image/webp,.heic,.heif");
  await pick(page);
  const status = section.getByRole("status").filter({ hasText: "Creating your preview…" });
  await expect(status).toBeVisible();
  await expect(section.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
  const upload = tiles(page, "en").nth(5);
  await expect(upload).toHaveAttribute("aria-pressed", "true");
  const result = section.getByRole("img", { name: "Indigo preview of your image", exact: true });
  await expect(result).toBeVisible({ timeout: 15_000 });
  await expect(result).toHaveAttribute("src", imageRoute);
  await expect.poll(() => result.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(section.getByText("$15.00", { exact: true })).toBeVisible();
  await expect(section.getByText("Your design", { exact: true }).first()).toBeVisible();
  await expect(section.getByText("Effect illustration. Each hand-dyed piece is unique.", { exact: true })).toBeVisible();
  await expect(section.getByRole("status").filter({ hasText: "Your preview is ready." })).toBeAttached();
  await expect(section.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  // The finished picture also becomes the upload tile's thumbnail.
  await expect(upload.getByRole("img", { name: "Your design" })).toBeVisible();
  expect(calls.intent).toBe(1);
  expect(calls.create).toBe(1);
  expect(calls.poll).toBeGreaterThanOrEqual(2);
  // Going back to a sample and returning to the result works.
  await tiles(page, "en").nth(0).click();
  await expect(upload).toHaveAttribute("aria-pressed", "false");
  await upload.click();
  await expect(upload).toHaveAttribute("aria-pressed", "true");
  await expect(result).toBeVisible();
  expect(errors).toEqual([]);
});

test("upload: a failed preview can be retried and then succeeds", async ({ page }) => {
  const calls = await mockApi(page, { polls: [{ state: "failed", attempts: 1 }], retryPolls: [{ state: "ready", attempts: 2 }] });
  await open(page, "/us");
  const section = playground(page, "en");
  await pick(page);
  const alert = section.getByRole("alert").filter({ hasText: "We couldn't create your preview. Try again or pick a sample." });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await section.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(section.getByRole("img", { name: "Indigo preview of your image", exact: true })).toBeVisible({ timeout: 15_000 });
  expect(calls.retry).toBe(1);
});

test("upload: after the last attempt there is no retry, only another image", async ({ page }) => {
  await mockApi(page, { polls: [{ state: "failed", attempts: 3 }] });
  await open(page, "/us");
  const section = playground(page, "en");
  await pick(page);
  await expect(section.getByRole("alert").filter({ hasText: "after several tries" })).toBeVisible({ timeout: 15_000 });
  await expect(section.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await expect(section.getByRole("button", { name: "Upload another image", exact: true })).toBeVisible();
});

test("upload: rejected, uncertain and daily-limit outcomes each get their own message", async ({ page }) => {
  const messages = messagesFor("en").playground.errors;
  const section = playground(page, "en");
  await mockApi(page, { polls: [{ state: "rejected", attempts: 1 }] });
  await open(page, "/us");
  await pick(page);
  await expect(section.getByRole("alert").filter({ hasText: messages.rejected })).toBeVisible({ timeout: 15_000 });
  await page.unrouteAll({ behavior: "ignoreErrors" });

  await mockApi(page, { polls: [{ state: "uncertain", attempts: 1 }] });
  await open(page, "/us");
  await pick(page);
  await expect(section.getByRole("status").filter({ hasText: messages.uncertain })).toBeVisible({ timeout: 15_000 });
  await page.unrouteAll({ behavior: "ignoreErrors" });

  await mockApi(page, { polls: [], create: { status: 429, body: { code: "daily_limit" } } });
  await open(page, "/us");
  await pick(page);
  await expect(section.getByRole("alert").filter({ hasText: messages.dailyLimit })).toBeVisible();
  await expect(section.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("upload: a file that is not an image, or is too large, is refused before any request", async ({ page }) => {
  const calls = await mockApi(page, { polls: [] });
  await open(page, "/us");
  const section = playground(page, "en");
  const messages = messagesFor("en").playground.errors;
  await pick(page, "notes.txt", "text/plain", Buffer.from("hello"));
  await expect(section.getByRole("alert").filter({ hasText: messages.format })).toBeVisible();
  await pick(page, "huge.png", "image/png", Buffer.alloc(15 * 1024 * 1024 + 1));
  await expect(section.getByRole("alert").filter({ hasText: messages.size })).toBeVisible();
  expect(calls.intent).toBe(0);
});

test("upload: cancelling a slow preview returns to the samples", async ({ page }) => {
  await mockApi(page, { polls: [{ state: "pending", attempts: 0 }] });
  await open(page, "/us");
  const section = playground(page, "en");
  await pick(page);
  await expect(section.getByRole("status").filter({ hasText: "Creating your preview…" })).toBeVisible();
  await section.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(section.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  await expect(tiles(page, "en").nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(tiles(page, "en").nth(5)).toHaveAccessibleName("Upload your image");
});

test("home pages stay clean on desktop and phone, in Arabic and Chinese", async ({ page }, info) => {
  const errors = watch(page);
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("Expected a configured viewport");
  for (const region of ["cn", "me", "us"]) {
    await open(page, `/${region}`);
    await playground(page, region === "cn" ? "zh" : region === "me" ? "ar" : "en").scrollIntoViewIfNeeded();
    await checkPage(page, info, errors);
  }
  if (info.project.name === "mobile") {
    await page.setViewportSize({ width: 844, height: 390 });
    for (const region of ["me", "us"]) {
      await open(page, `/${region}`);
      await checkPage(page, info, errors);
    }
    await page.setViewportSize(viewport);
  }
  expect(errors).toEqual([]);
});
