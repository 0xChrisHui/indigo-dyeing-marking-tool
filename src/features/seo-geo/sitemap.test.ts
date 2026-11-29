import { expect, it } from "vitest";
import sitemap from "@/app/sitemap";

const entries = sitemap();
const pathOf = (url: string) => new URL(url).pathname;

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
