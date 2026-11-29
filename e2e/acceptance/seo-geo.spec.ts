import { expect, test } from "@playwright/test";
import { delivered } from "../support/delivered";

if (delivered("seo-geo")) {
  test("seo-geo:indexing", async ({ page, request }) => {
    await page.goto("/eu");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute("href", /\/global(?:\/|$)/);
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).toContain('hreflang="en"');
  });
}
