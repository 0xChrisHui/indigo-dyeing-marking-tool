import { expect, test } from "@playwright/test";
import { checkPage, pageErrors } from "../support/assertions";
import { delivered } from "../support/delivered";

if (delivered("customize")) {
  test("customize:preview", async ({ page }, info) => {
    const errors = pageErrors(page);
    await page.goto("/eu/customize");
    await page.getByRole("button", { name: "Pick a sample" }).click();
    await page.getByRole("button", { name: /rings/i }).first().click();
    await page.getByRole("button", { name: "Create preview" }).click();
    const preview = page.getByRole("img", { name: /preview/i });
    await expect(preview).toBeVisible();
    const src = await preview.getAttribute("src");
    expect(src).toBeTruthy();
    await page.reload();
    await expect(preview).toHaveAttribute("src", src ?? "");
    await expect(page.getByText(/illustration only/i)).toBeVisible();
    await checkPage(page, info, errors);
  });
}
