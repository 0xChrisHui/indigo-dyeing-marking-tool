import { expect, test } from "@playwright/test";
import { checkPage, pageErrors } from "../support/assertions";
import { delivered } from "../support/delivered";

if (delivered("visual-fx")) {
  test("visual-fx:degradation", async ({ page }, info) => {
    const errors = pageErrors(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/eu?fx=off");
    await expect(page.getByRole("img", { name: /indigo/i }).first()).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
    await checkPage(page, info, errors);
  });
}
