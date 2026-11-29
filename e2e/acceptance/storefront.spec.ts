import { expect, test } from "@playwright/test";
import { checkPage, pageErrors } from "../support/assertions";
import { delivered } from "../support/delivered";
import { labels } from "../support/labels";

if (delivered("storefront")) {
  test("storefront:catalog", async ({ page }, info) => {
    const errors = pageErrors(page);
    await page.goto("/eu/products");
    await page.getByRole("main").getByRole("link", { name: /scarf/i }).first().click();
    await expect(page.getByRole("button", { name: labels["商品页主按钮"].en }).or(page.getByRole("link", { name: labels["商品页主按钮"].en }))).toBeVisible();
    await expect(page.getByText(labels["周期说明"].en)).toBeVisible();
    await expect(page.getByText(labels["关税提示"].en)).toBeVisible();
    await expect(page.getByText(labels["价格示例标记"].en).first()).toBeVisible();
    await checkPage(page, info, errors);
    await page.goto("/cn/contact");
    await expect(page.getByText(labels["咨询（`/cn`）"].zh.split(" / ")[0] ?? "邮箱", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "发送留言" })).toBeVisible();
    await expect(page.getByText(/whatsapp|微信/i)).toHaveCount(0);
  });
}
