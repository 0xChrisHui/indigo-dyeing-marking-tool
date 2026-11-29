import { expect, test } from "@playwright/test";
import { acceptance, json, moduleTest, names, open } from "../support/acceptance";
import { checkPage, pageErrors } from "../support/assertions";
import { labels } from "../support/labels";
import { checkEntryRouting } from "../support/routing-matrix";

const write = moduleTest("storefront");

acceptance("storefront", () => {
  test("storefront:catalog", async ({ page }, info) => {
    const errors = pageErrors(page);
    await page.goto("/eu/products");
    await page.getByRole("main").getByRole("link", { name: /scarf/i }).first().click();
    await expect(page.getByRole("button", { name: labels["商品页主按钮"].en }).or(page.getByRole("link", { name: labels["商品页主按钮"].en }))).toBeVisible();
    await expect(page.getByText(labels["周期说明"].en)).toBeVisible();
    await expect(page.getByText(labels["关税提示"].en)).toBeVisible();
    await expect(page.getByText(labels["价格示例标记"].en).first()).toBeVisible();
    await expect(page.getByRole("table", { name: "Price tiers", exact: true }).getByRole("row").nth(1)).toBeVisible();
    await expect(page.getByRole("list", { name: "Sizes" })).toBeVisible();
    await checkPage(page, info, errors);
    await page.goto("/cn/contact");
    await expect(page.getByText(labels["咨询（`/cn`）"].zh.split(" / ")[0] ?? "邮箱", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "发送留言" })).toBeVisible();
    await expect(page.getByText(/whatsapp|微信/i)).toHaveCount(0);
  });

  test("storefront:region-switch", async ({ page }, info) => {
    const errors = pageErrors(page);
    await open(page, "/eu");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const name of names("导航")) await expect(page.getByRole("navigation").getByRole("link", { name, exact: true })).toBeVisible();
    await page.getByText(labels["区域切换"].en, { exact: true }).first().click();
    await page.getByRole("combobox", { name: labels["区域切换"].en }).selectOption("me");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/\/me$/);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await checkPage(page, info, errors);
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("Expected a configured viewport");
    await page.setViewportSize({ width: Math.max(viewport.width, viewport.height), height: Math.min(viewport.width, viewport.height) });
    await checkPage(page, info, errors);
  });

  test("storefront:entry-precedence", async ({ page, request }) => {
    await checkEntryRouting(request);
    await open(page, "/eu");
    await page.getByText(labels["区域切换"].en, { exact: true }).first().click();
    await page.getByRole("combobox", { name: labels["区域切换"].en }).selectOption("cn");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/\/cn$/);
    await page.reload();
    await open(page, "/");
    await expect(page).toHaveURL(/\/cn$/);
  });

  write("storefront:cn-contact", async ({ page, seed }) => {
    const fixture = await seed({ contactLimit: 2 });
    await fixture.signIn(page.request, "guest");
    await open(page, "/cn/products/sample-scarf");
    const priceData = await json(await page.request.get("/cn/products/sample-scarf/prices", { maxRedirects: 0 }));
    expect(priceData).toMatchObject({ currency: "CNY", fx: 6.7, tiers: [
      { source: "fx", usdCents: 4000, amount: 26800 },
      { source: "configured", amount: 29900 },
    ] });
    const price = page.getByRole("table", { name: "价格档" });
    await expect(price).toContainText(/(?:CNY|[¥￥])\s*268(?:\.00)?/);
    await expect(price).toContainText(/(?:CNY|[¥￥])\s*299(?:\.00)?/);
    await open(page, "/cn/contact");
    const [email, message, send] = names("咨询（`/cn`）", "zh");
    const body = "Synthetic contact " + fixture.identity.runId;
    const address = "buyer@example.invalid";
    await page.getByRole("textbox", { name: email, exact: true }).fill(address);
    await page.getByRole("textbox", { name: message, exact: true }).fill(body);
    const created = page.waitForResponse((response) => new URL(response.url()).pathname === "/cn/contact/message");
    await page.getByRole("button", { name: send, exact: true }).click();
    expect((await created).status()).toBe(201);
    await expect(page.getByRole("status")).toBeVisible();
    const accepted = await fixture.state<{ messages: { id: string; body: string }[] }>();
    expect(accepted.messages).toEqual([{ id: expect.any(String), body }]);
    for (const code of [201, 429]) {
      const response = await page.request.post("/cn/contact/message", { data: { email: address, message: body + code } });
      expect(response.status()).toBe(code);
    }
    const state = await fixture.state<{ messages: unknown[] }>();
    expect(state.messages).toHaveLength(2);
    await expect(page.getByRole("link", { name: /whatsapp|微信/i })).toHaveCount(0);
    await fixture.signIn(page.request, "admin");
    await open(page, "/debug");
    await expect(page.getByText(accepted.messages[0]?.id ?? "missing", { exact: false })).toBeVisible();
    await expect(page.getByText(body, { exact: false })).toHaveCount(0);
    await expect(page.getByText(address, { exact: false })).toHaveCount(0);
  });

  test("storefront:legal", async ({ page }) => {
    const slugs = ["terms", "privacy", "returns", "report"];
    for (const [index, name] of names("法务页").entries()) {
      await open(page, "/eu");
      await page.getByRole("link", { name, exact: true }).click();
      await expect(page).toHaveURL("/eu/" + slugs[index]);
      await expect(page.getByRole("heading", { name: labels["法务页眉"].en })).toBeVisible();
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    }
  });

  test("storefront:traditional", async ({ page }) => {
    await open(page, "/cn");
    const [traditional, simplified] = names("简繁切换（`/cn`）", "zh");
    await page.getByRole("button", { name: traditional, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hant");
    await expect(page.getByRole("link", { name: "商店", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "聯繫我們", exact: true })).toBeVisible();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hant");
    await page.getByRole("button", { name: simplified?.split("（")[0], exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "zh");
    await expect(page.getByRole("link", { name: "联系我们", exact: true })).toBeVisible();
  });
});
