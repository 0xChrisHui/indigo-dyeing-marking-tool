import { expect, it } from "vitest";
import { jsonLdText, productJsonLd, regionAlternates, regionLanguage } from "./seo";

it("publishes the planned language tag for every region", () => {
  expect(regionLanguage).toEqual({ eu: "en-GB", us: "en-US", latam: "es", me: "ar", cn: "zh-Hans", global: "en" });
});

it("links every region page to every other, with the Global page as the default", () => {
  expect(regionAlternates().languages).toEqual({
    "en-GB": "/eu", "en-US": "/us", es: "/latam", ar: "/me", "zh-Hans": "/cn", en: "/global", "x-default": "/global",
  });
});

it("keeps the same path in every alternate", () => {
  const { languages } = regionAlternates("/products/sample-scarf");
  expect(languages["en-GB"]).toBe("/eu/products/sample-scarf");
  expect(languages["x-default"]).toBe("/global/products/sample-scarf");
  expect(Object.values(languages).every((href) => href.endsWith("/products/sample-scarf"))).toBe(true);
});

it("describes a product without ratings or reviews", () => {
  const data = productJsonLd({ name: "Indigo scarf", description: "Hand dyed", image: "/fixtures/content-library/rings-sample.jpg" });
  expect(data).toMatchObject({ "@context": "https://schema.org", "@type": "Product", name: "Indigo scarf" });
  expect(data).not.toHaveProperty("aggregateRating");
  expect(data).not.toHaveProperty("review");
});

it("cannot be used to close the script tag", () => {
  const text = jsonLdText(productJsonLd({ name: "</script><script>alert(1)</script>", description: "d", image: "/i.jpg" }));
  expect(text).not.toContain("<");
  expect(JSON.parse(text).name).toBe("</script><script>alert(1)</script>");
});
