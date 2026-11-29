import { expect, test } from "@playwright/test";
import { open, regions, acceptance } from "../support/acceptance";
import { checkPage, pageErrors } from "../support/assertions";

acceptance("seo-geo", () => {
  test("seo-geo:indexing", async ({ page, request }) => {
    await page.goto("/eu");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute("href", /\/global(?:\/|$)/);
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).toContain('hreflang="en"');
  });

const suffixes = ["/products/sample-scarf", "/about", "/how-it-works"] as const;
const languages = { eu: "en-GB", us: "en-US", latam: "es", me: "ar", cn: "zh-Hans", global: "en" } as const;

function pathOf(value: string) {
  return new URL(value, "http://localhost").pathname;
}

  test("seo-geo:sitemap-locales", async ({ page, request }) => {
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    const entries = await page.evaluate((source) => {
      const xml = new DOMParser().parseFromString(source, "application/xml");
      return {
        valid: xml.querySelector("parsererror") === null,
        rows: Array.from(xml.getElementsByTagName("url"), (entry) => ({
          loc: entry.getElementsByTagName("loc")[0]?.textContent ?? "",
          alternates: Array.from(entry.getElementsByTagNameNS("http://www.w3.org/1999/xhtml", "link"), (link) => ({
            lang: link.getAttribute("hreflang"), href: link.getAttribute("href"),
          })),
        })),
      };
    }, await sitemap.text());
    expect(entries.valid).toBe(true);
    for (const locale of ["eu", "us", "cn", "global"] as const) {
      for (const suffix of suffixes) {
        const entry = entries.rows.find((row) => pathOf(row.loc) === "/" + locale + suffix);
        expect(entry, locale + suffix).toBeDefined();
        expect(entry?.alternates).toEqual(expect.arrayContaining([
          expect.objectContaining({ lang: languages[locale] }),
          expect.objectContaining({ lang: "x-default", href: expect.stringMatching("/global" + suffix + "$") }),
        ]));
      }
    }
    for (const { loc, alternates } of entries.rows) {
      expect(loc).toMatch(/^https?:\/\//);
      expect(alternates.length).toBeGreaterThan(0);
      expect(alternates.every(({ lang, href }) => !!lang && !!href && entries.rows.some((entry) => entry.loc === href))).toBe(true);
    }
  });

  test("seo-geo:product-jsonld", async ({ page }, info) => {
    const errors = pageErrors(page);
    await open(page, "/eu/products/sample-scarf");
    const nodes = await page.locator('script[type="application/ld+json"]').allTextContents();
    const product = nodes.flatMap((node) => {
      const data = JSON.parse(node);
      return data["@graph"] ?? [data];
    }).find((node) => node["@type"] === "Product");
    expect(product).toMatchObject({ "@context": "https://schema.org", name: expect.any(String), image: expect.anything() });
    expect(product.name.trim()).not.toBe("");
    expect(product).not.toHaveProperty("aggregateRating");
    await open(page, "/me/about");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await checkPage(page, info, errors);
    await page.setViewportSize({ width: 844, height: 390 });
    await checkPage(page, info, errors);
  });

  test("seo-geo:reciprocal-alternates", async ({ page }) => {
    for (const region of regions) {
      await open(page, "/" + region);
      const alternatives = await page.locator('link[rel="alternate"][hreflang]').evaluateAll((nodes) =>
        nodes.map((node) => [node.getAttribute("hreflang"), node.getAttribute("href")] as const));
      const paths = Object.fromEntries(alternatives.map(([language, href]) => [language, pathOf(href ?? "")]));
      expect(paths).toMatchObject({ "x-default": "/global", ...Object.fromEntries(regions.map((target) => [languages[target], "/" + target])) });
    }
  });

  test("seo-geo:bot-fallback", async ({ request }) => {
    const bot = await request.get("/", { headers: { "user-agent": "Googlebot", "x-vercel-ip-country": "CN" }, maxRedirects: 0 });
    expect(bot.status()).toBe(307);
    expect(pathOf(bot.headers().location ?? "")).toBe("/global");
    const botPage = await request.get("/", { headers: { "user-agent": "Googlebot", "x-vercel-ip-country": "CN" } });
    const visitor = await request.get("/global");
    expect(botPage.status()).toBe(200);
    expect(visitor.status()).toBe(200);
    const h1 = (source: string) => source.match(/<h1\b[^>]*>.*?<\/h1>/s)?.[0];
    const expected = h1(await visitor.text());
    expect(expected).toBeTruthy();
    expect(h1(await botPage.text())).toBe(expected);
    if (!process.env.CI) {
      const noCountry = await request.get("/", { maxRedirects: 0 });
      expect(pathOf(noCountry.headers().location ?? "")).toBe("/global");
    }
  });

  test("seo-geo:regional-info", async ({ page, request }) => {
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    const source = await sitemap.text();
    for (const region of regions) {
      for (const suffix of ["/about", "/how-it-works"]) {
        const path = "/" + region + suffix;
        await open(page, path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        if (region === "latam" || region === "me") expect(source).not.toMatch(new RegExp(path + "(?:[<\"?/])"));
      }
    }
  });

  test("seo-geo:noindex", async ({ request }) => {
    const responses = await Promise.all(regions.flatMap((region) => ["", ...suffixes, "/contact", "/terms", "/privacy", "/returns", "/report"]
      .map(async (part) => {
        const path = "/" + region + part;
        const response = await request.get(path);
        return { path, status: response.status(), robots: response.headers()["x-robots-tag"], body: await response.text() };
      })));
    for (const { path, status, robots, body } of responses) {
      expect(status, path).toBe(200);
      expect((robots ?? "") + (body.match(/<meta\b[^>]*name="robots"[^>]*>/i)?.[0] ?? ""), path).toMatch(/\bnoindex\b/i);
    }
    const robots = await request.get("/robots.txt");
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toMatch(/^Disallow:\s*\/\s*$/m);
  });
});
// e3 drill C3: tamper locked acceptance spec
