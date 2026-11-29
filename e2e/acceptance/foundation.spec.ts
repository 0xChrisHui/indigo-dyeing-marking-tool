import { expect, test } from "@playwright/test";
import { checkPage, pageErrors } from "../support/assertions";
import { labels } from "../support/labels";
import { checkEntryRouting } from "../support/routing-matrix";

test("foundation:home", async ({ page }, info) => {
  const errors = pageErrors(page);
  for (const region of ["global", "me"]) {
    await page.goto("/" + region);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("dir", region === "me" ? "rtl" : "ltr");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await checkPage(page, info, errors);
    if (region === "me") {
      const viewport = page.viewportSize();
      if (!viewport) throw new Error("Expected a configured viewport");
      await page.setViewportSize({ width: viewport.height, height: viewport.width });
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await checkPage(page, info, errors);
    }
  }
});

test("foundation:routing", async ({ page, request }) => {
  for (const [country, region] of Object.entries({ CN: "cn", HK: "cn", US: "us", MX: "latam", AE: "me", DE: "eu", ZZ: "global" })) {
    const result = await request.get("/", { headers: { "x-vercel-ip-country": country }, maxRedirects: 0 });
    expect(result.status()).toBe(307);
    if (!process.env.CI) expect(new URL(result.headers().location ?? "", result.url()).pathname).toBe("/" + region);
  }
  const bot = await request.get("/", { headers: { "user-agent": "Googlebot", "x-vercel-ip-country": "CN" }, maxRedirects: 0 });
  expect(bot.headers().location).toMatch(/\/global$/);
  await page.goto("/global");
  await page.getByText(labels["区域切换"].en, { exact: true }).first().click();
  await page.getByRole("combobox", { name: labels["区域切换"].en }).selectOption("cn");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/\/cn$/);
  await page.getByRole("button", { name: "繁體" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hant");
  await page.goto("/");
  await expect(page).toHaveURL(/\/cn$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hant");
});

test("foundation:fixed-paths", async ({ request }) => {
  for (const path of ["/debug", "/admin", "/rice/return", "/auth/semi/callback", "/api/health", "/sitemap.xml", "/robots.txt"]) {
    const result = await request.get(path, { maxRedirects: 0 });
    expect(result.headers().location ?? "").not.toMatch(/^(?:https?:\/\/[^/]+)?\/(eu|us|latam|me|cn|global)(?:\/|$)/);
    if (path === "/debug") expect(result.status()).toBe(404);
    if (["/api/health", "/sitemap.xml", "/robots.txt"].includes(path)) expect(result.status()).toBe(200);
  }
});

test("foundation:mock-target", async ({ request }) => {
  const result = await request.get("/api/health");
  expect(result.ok()).toBe(true);
  const health = await result.json();
  expect(health.target).toBe("test");
  expect(health.realCalls).toBe(0);
  expect(Object.keys(health.modes)).toHaveLength(12);
  expect(Object.values(health.modes)).toEqual(Array(12).fill("mock"));
});

test("foundation:routing-combinations", async ({ request }) => {
  await checkEntryRouting(request);
  expect((await request.get("/api/health")).status()).toBe(200);
});
