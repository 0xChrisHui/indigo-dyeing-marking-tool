import { existsSync, readdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { checkPage, pageErrors } from "../support/assertions";
import { delivered } from "../support/delivered";

if (delivered("template-final")) {
  test("template-final:shell", async ({ page }, info) => {
    expect(existsSync("docs/template-guide.md")).toBe(true);
    expect(readdirSync("config").length).toBeGreaterThan(0);
    const errors = pageErrors(page);
    for (const region of ["global", "eu", "us", "latam", "cn", "me"]) {
      const result = await page.goto("/" + region);
      expect(result?.ok()).toBe(true);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
    await checkPage(page, info, errors);
  });
}
