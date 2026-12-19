import { afterEach, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";

const entries = sitemap();
const pathOf = (url: string) => new URL(url).pathname;

afterEach(() => vi.unstubAllEnvs());

it("uses the configured site address for sitemap entries, alternates and robots", () => {
  const origin = "https://canonical.example.test:8443";
  vi.stubEnv("SEO_SITE_URL", origin + "/");
  vi.stubEnv("VERCEL_URL", "preview.example.test");

  const urls = sitemap().flatMap(({ url, alternates }) => [url, ...Object.values(alternates?.languages ?? {})]);
  expect(new Set(urls.map((url) => url && new URL(url).origin))).toEqual(new Set([origin]));
  expect(robots().sitemap).toBe(origin + "/sitemap.xml");
});

it.each([
  undefined,
  "  ",
  "canonical.example.test",
  "https://user@canonical.example.test",
  "https://@canonical.example.test",
  "https://:@canonical.example.test",
  "https://canonical.example.test/about",
  "https://canonical.example.test/?source=preview",
  "https://canonical.example.test/#home",
  "https://canonical.example.test:invalid",
  "ftp://canonical.example.test",
])("uses the deployment fallback when the configured site is missing or invalid (%s)", (value) => {
  vi.stubEnv("SEO_SITE_URL", value);
  vi.stubEnv("VERCEL_URL", "preview.example.test");

  expect(sitemap()[0]?.url).toBe("https://preview.example.test/eu");
  expect(robots().sitemap).toBe("https://preview.example.test/sitemap.xml");
});

it("uses the local port when the site and deployment addresses are unset", () => {
  vi.stubEnv("SEO_SITE_URL", undefined);
  vi.stubEnv("VERCEL_URL", undefined);
  vi.stubEnv("PORT", "4312");

  expect(sitemap()[0]?.url).toBe("http://localhost:4312/eu");
  expect(robots().sitemap).toBe("http://localhost:4312/sitemap.xml");
});

it("lists no Spanish or Arabic region page until their back translations are approved", () => {
  const paths = entries.map(({ url }) => pathOf(url));
  expect(paths.filter((path) => /^\/(latam|me)(\/|$)/.test(path))).toEqual([]);
});

it("keeps the confirmed regions for the home page, products and information pages", () => {
  const paths = entries.map(({ url }) => pathOf(url));
  for (const region of ["eu", "us", "cn", "global"]) {
    expect(paths).toContain("/" + region);
    expect(paths).toContain("/" + region + "/products/sample-scarf");
    expect(paths).toContain("/" + region + "/about");
    expect(paths).toContain("/" + region + "/how-it-works");
  }
});

it("only names alternates that are themselves listed, with the Global page as default", () => {
  const listed = new Set(entries.map(({ url }) => url));
  for (const { url, alternates } of entries) {
    const languages = alternates?.languages ?? {};
    expect(Object.values(languages).every((href) => typeof href === "string" && listed.has(href)), url).toBe(true);
    expect(languages["x-default"]).toBe(url.replace(/\/(eu|us|cn|global)(?=\/|$)/, "/global"));
  }
});
