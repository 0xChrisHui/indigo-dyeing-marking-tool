import { expect, test } from "@playwright/test";
import { open } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";
import { galleryCodes, gallerySplit } from "../../../src/features/storefront/playground-data";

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
      // The home page keeps five of the ten pieces (the other five are the Playground tiles); /products lists all ten.
      const codes = suffix === "" ? gallerySplit[assets].home : galleryCodes;
      await expect(cards).toHaveCount(codes.length);
      for (const [index, card] of (await cards.all()).entries()) {
        const no = codes[index];
        const photo = card.getByRole("img", { name: /\S/ });
        const renderedSrc = new URL((await photo.getAttribute("src")) ?? "", page.url());
        const originalSrc = new URL(renderedSrc.searchParams.get("url") ?? renderedSrc.pathname, page.url());
        expect(originalSrc.pathname).toBe(`/gallery/${assets}/${no}.webp`);
        // The products page loads its first row eagerly (five grid cards, the first one high priority). On the home
        // page the hero and the Playground stage sit above the gallery, so every gallery photo stays lazy.
        if (suffix === "/products" && index < 5) await expect(photo).toHaveAttribute("loading", "eager");
        else await expect(photo).toHaveAttribute("loading", "lazy");
        if (suffix === "/products" && index === 0) await expect(photo).toHaveAttribute("fetchpriority", "high");
        else await expect(photo).not.toHaveAttribute("fetchpriority", "high");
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
    // cn-03 (the curled dragon) is on both the home gallery and /products.
    await expect(gallery.getByText("靛藍 · 03", { exact: true })).toBeVisible();
    await expect(gallery.getByRole("img", { name: "藍染布上的盤龍紋樣", exact: true })).toBeVisible();
  }
});

test("shows the collection tiles on the home page and keeps the English block left to right in Arabic", async ({ page }) => {
  await open(page, "/me");
  const collection = page.getByRole("region", { name: "Indigo collection", exact: true });
  await expect(collection).toHaveAttribute("lang", "en");
  await expect(collection).toHaveAttribute("dir", "ltr");
  await expect(collection.getByRole("listitem")).toHaveCount(3);
  await expect(collection.getByRole("link", { name: "Browse products", exact: true })).toHaveAttribute("href", "/me/products");
  for (const name of ["Indigo scarf", "Indigo T-shirt", "Indigo canvas tote"]) {
    const link = collection.getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", /^\/me\/products\/sample-/);
    const box = await collection.getByRole("listitem").filter({ has: page.getByRole("link", { name, exact: true }) }).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  // The gallery no longer carries the customize button; the Playground header links to the full customize page.
  await expect(page.getByRole("link", { name: "إنشاء معاينة مخصّصة", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "فتح صفحة التخصيص الكاملة", exact: true })).toHaveAttribute("href", "/me/customize");
});
