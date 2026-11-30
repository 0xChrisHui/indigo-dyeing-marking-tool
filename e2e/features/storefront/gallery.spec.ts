import { expect, test } from "@playwright/test";
import { open } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";

const galleries = [
  { region: "cn", assets: "cn", name: "地区蓝染图库", locale: "zh", currency: "CNY", amount: 100 },
  { region: "us", assets: "us", name: "Regional indigo gallery", locale: "en", currency: "USD", amount: 15 },
  { region: "eu", assets: "eu", name: "Regional indigo gallery", locale: "en", currency: "EUR", amount: 15 },
  { region: "latam", assets: "latam", name: "Galería regional de índigo", locale: "es", currency: "USD", amount: 15 },
  { region: "me", assets: "me", name: "معرض النيلي الإقليمي", locale: "ar", currency: "USD", amount: 15 },
  { region: "global", assets: "us", name: "Regional indigo gallery", locale: "en", currency: "USD", amount: 15 },
] as const;

for (const { region, assets, name, locale, currency, amount } of galleries) {
  test(`shows the regional gallery on the ${region} home and products pages`, async ({ page }, info) => {
    const errors = pageErrors(page);
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("Expected a configured viewport");
    const price = new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount);
    const gallery = page.getByRole("region", { name, exact: true });

    for (const suffix of ["", "/products"]) {
      await open(page, `/${region}${suffix}`);
      const cards = gallery.getByRole("listitem");
      await expect(cards).toHaveCount(10);
      for (const [index, card] of (await cards.all()).entries()) {
        const no = String(index + 1).padStart(2, "0");
        const photo = card.getByRole("img", { name: /\S/ });
        const renderedSrc = new URL((await photo.getAttribute("src")) ?? "", page.url());
        const originalSrc = new URL(renderedSrc.searchParams.get("url") ?? renderedSrc.pathname, page.url());
        expect(originalSrc.pathname).toBe(`/gallery/${assets}/${no}.webp`);
        await expect(photo).toHaveAttribute("loading", "lazy");
        await expect(photo).toHaveAttribute("width", "1200");
        await expect(photo).toHaveAttribute("height", "675");
        await expect(card.getByText(price, { exact: true })).toBeVisible();
      }
      const lastPhoto = cards.last().getByRole("img");
      await lastPhoto.scrollIntoViewIfNeeded();
      await expect.poll(() => lastPhoto.evaluate((photo: HTMLImageElement) => photo.naturalWidth)).toBeGreaterThan(0);
      if (region === "me") {
        const viewports = info.project.name === "mobile" ? [viewport, { width: 844, height: 390 }] : [viewport];
        for (const size of viewports) {
          await page.setViewportSize(size);
          await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
          await expect(gallery.getByRole("img", { name: "قماش أزرق بنقشة كبش", exact: true })).toBeVisible();
          const overflows = await gallery.getByRole("img").evaluateAll((photos) =>
            photos.some((photo) => photo.clientWidth > (photo.closest("li")?.clientWidth ?? 0)),
          );
          expect(overflows).toBe(false);
          await checkPage(page, info, errors);
        }
        await page.setViewportSize(viewport);
      }
    }
    expect(errors).toEqual([]);
  });
}

test("uses Traditional Chinese gallery messages on both routes after switching", async ({ page }) => {
  await open(page, "/cn");
  await page.getByRole("button", { name: "繁體", exact: true }).click();
  const gallery = page.getByRole("region", { name: "地區藍染圖庫", exact: true });
  for (const suffix of ["", "/products"]) {
    await open(page, `/cn${suffix}`);
    await expect(gallery).toHaveAttribute("lang", "zh-Hant");
    await expect(gallery.getByText("靛藍 · 01", { exact: true })).toBeVisible();
    await expect(gallery.getByRole("img", { name: "藍染布上的貓臉紋樣", exact: true })).toBeVisible();
  }
});
