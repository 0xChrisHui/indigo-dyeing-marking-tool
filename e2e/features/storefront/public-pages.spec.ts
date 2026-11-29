import { expect, test } from "@playwright/test";
import { json, open, regions } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";

test("regional homepages link to the catalog and four policy pages", async ({ page }, info) => {
  const errors = pageErrors(page);
  for (const region of regions) {
    await open(page, "/" + region);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(main.getByRole("navigation").getByRole("link")).toHaveCount(4);
  }

  await open(page, "/eu");
  await page.getByRole("link", { name: "Privacy", exact: true }).click();
  await expect(page).toHaveURL("/eu/privacy", { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Pending legal review" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await checkPage(page, info, errors);
});

test("scarf details and price API use the same currency and amount", async ({ page }, info) => {
  const errors = pageErrors(page);
  await open(page, "/cn");
  await page.getByRole("link", { name: "蓝染商品" }).click();
  await expect(page).toHaveURL("/cn/products", { timeout: 20_000 });
  await page.getByRole("link", { name: "蓝染方巾" }).click();
  await expect(page).toHaveURL("/cn/products/sample-scarf", { timeout: 20_000 });
  const prices = await json<{ currency: string; tiers: { amount: number }[] }>(
    await page.request.get("/cn/products/sample-scarf/prices"),
  );
  expect(prices.currency).toBe("CNY");
  expect(prices.tiers.length).toBeGreaterThan(0);
  const money = new Intl.NumberFormat("zh", { style: "currency", currency: "CNY", numberingSystem: "latn" });
  const table = page.getByRole("table", { name: "价格档" });
  for (const tier of prices.tiers) await expect(table.getByText(money.format(tier.amount / 100)).first()).toBeVisible();
  await expect(page.getByText("示例价格")).toBeVisible();
  await expect(page.getByRole("link", { name: "开始定制" })).toHaveAttribute("href", "/cn/customize");
  await checkPage(page, info, errors);
});

test("Arabic catalog and product support portrait and landscape", async ({ page }, info) => {
  const errors = pageErrors(page);
  await open(page, "/me/products");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.getByRole("link", { name: "وشاح نيلي" }).click();
  await expect(page).toHaveURL("/me/products/sample-scarf", { timeout: 20_000 });
  await expect(page.getByRole("table", { name: "الأسعار حسب المقاس" })).toBeVisible();
  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    await checkPage(page, info, errors);
  }
});
