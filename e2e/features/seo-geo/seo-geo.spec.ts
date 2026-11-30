import { expect, test } from "@playwright/test";
import { open } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";

test("English information fallback in /me remains readable in portrait and landscape", async ({ page }, info) => {
  const errors = pageErrors(page);
  await open(page, "/me/about");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("article")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1, name: "About the indigo workshop" })).toBeVisible();
  await expect(page.getByRole("link", { name: "How it works", exact: true })).toHaveAttribute("href", "/me/how-it-works");
  await checkPage(page, info, errors);
  await page.setViewportSize({ width: 844, height: 390 });
  await checkPage(page, info, errors);
});

test("information metadata and sitemap share the same approved alternates", async ({ page, request }) => {
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  const entries = await page.evaluate((source) => {
    const xml = new DOMParser().parseFromString(source, "application/xml");
    return Array.from(xml.getElementsByTagName("url"), (entry) => ({
      url: entry.getElementsByTagName("loc")[0]?.textContent ?? "",
      languages: Object.fromEntries(
        Array.from(entry.getElementsByTagNameNS("http://www.w3.org/1999/xhtml", "link"))
          .map((link) => [link.getAttribute("hreflang"), link.getAttribute("href")]),
      ),
    }));
  }, await sitemap.text());
  const robots = await request.get("/robots.txt");
  expect(robots.ok()).toBe(true);
  const declaration = (await robots.text()).match(/^Sitemap:\s*(\S+)$/m)?.[1];
  expect(declaration).toBeDefined();
  expect(new Set(entries.map(({ url }) => new URL("/sitemap.xml", url).href))).toEqual(new Set([declaration]));

  const infoEntries = entries.filter(({ url }) => new URL(url).pathname.endsWith("/about"));
  expect(infoEntries.map(({ url }) => new URL(url).pathname).sort()).toEqual(["/cn/about", "/eu/about", "/global/about", "/us/about"]);

  for (const { url, languages } of infoEntries) {
    await open(page, new URL(url).pathname);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", url);
    const alternateLinks = await page.locator('link[rel="alternate"][hreflang]').evaluateAll((links) =>
      links.map((link) => [link.getAttribute("hreflang") ?? "", link.getAttribute("href") ?? ""] as const));
    const paths = Object.fromEntries(alternateLinks.map(([language, href]) => [language, new URL(href).pathname]));
    expect(paths).toEqual({ "en-GB": "/eu/about", "en-US": "/us/about", "zh-Hans": "/cn/about", en: "/global/about", "x-default": "/global/about" });
    expect(Object.fromEntries(alternateLinks)).toEqual(languages);
  }
});
