import { expect, test } from "@playwright/test";
import { checkPage, pageErrors } from "../../support/assertions";

test("visitors can browse all three made-to-order products", async ({ page }, info) => {
  const errors = pageErrors(page);
  await page.goto("/eu");
  await page.getByRole("link", { name: "Browse products" }).click();
  await page.waitForURL("**/eu/products");
  await expect(page.getByRole("link", { name: "Indigo scarf" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Indigo T-shirt" })).toBeVisible();
  await page.getByRole("link", { name: "Indigo canvas tote" }).click();
  await page.waitForURL("**/eu/products/sample-tote");
  await expect(page.getByRole("heading", { name: "Indigo canvas tote", level: 1 })).toBeVisible();
  await expect(page.getByRole("table", { name: "Price tiers" })).toContainText("Sample price");
  await expect(page.getByRole("link", { name: "Customize this piece" })).toHaveAttribute("href", "/eu/customize?product=sample-tote");
  await checkPage(page, info, errors);
});

test("Arabic catalogue stays within portrait and landscape viewports", async ({ page }, info) => {
  const errors = pageErrors(page);
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/me");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await checkPage(page, info, errors);
  await page.getByRole("link", { name: "تصفّح المنتجات" }).click();
  await page.waitForURL("**/me/products");
  await page.getByRole("link", { name: "وشاح نيلي", exact: true }).click();
  await page.waitForURL("**/me/products/sample-scarf");
  await expect(page.getByRole("table", { name: "الأسعار حسب المقاس" })).toBeVisible();
  await checkPage(page, info, errors);

  const viewport = page.viewportSize();
  if (!viewport) throw new Error("A viewport is required");
  await page.setViewportSize({ width: Math.max(viewport.width, viewport.height), height: Math.min(viewport.width, viewport.height) });
  await checkPage(page, info, errors);
});

test("legal drafts and the China consultation remain available", async ({ page }) => {
  await page.goto("/eu");
  for (const [name, slug] of [["Terms", "terms"], ["Privacy", "privacy"], ["Returns", "returns"], ["Report a problem", "report"]]) {
    await page.getByRole("navigation", { name: "Legal information" }).getByRole("link", { name, exact: true }).click();
    await page.waitForURL("**/eu/" + slug);
    await expect(page.getByRole("heading", { name: "Pending legal review" })).toBeVisible();
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  }
  await page.goto("/cn/contact");
  await expect(page.getByRole("textbox", { name: "邮箱" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "留言" })).toBeVisible();
  await expect(page.getByRole("button", { name: "发送留言" })).toBeVisible();
  await expect(page.getByRole("link", { name: /whatsapp|微信/i })).toHaveCount(0);
});
