import { expect, test } from "@playwright/test";
import { delivered } from "../support/delivered";
import { labels } from "../support/labels";

if (delivered("rice-points")) {
  test("rice-points:scope", async ({ page }) => {
    for (const region of ["cn", "eu"]) {
      const response = await page.goto("/" + region + "/pay");
      expect(response?.ok()).toBe(true);
      const option = page.getByRole("button", { name: labels["稻米按钮（仅 `/cn`）"].zh });
      if (region === "cn") await expect(option).toBeVisible();
      else await expect(option).toHaveCount(0);
    }
  });
}
