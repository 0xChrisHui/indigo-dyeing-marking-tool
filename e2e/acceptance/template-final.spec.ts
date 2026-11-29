import { existsSync, readdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { acceptance } from "../support/acceptance";
import { checkPage, pageErrors } from "../support/assertions";
import { rehearseTemplate } from "../support/template-rehearsal";

acceptance("template-final", () => {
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

  test("template-final:config-copy", async ({ browser }, info) => {
    test.setTimeout(17 * 60_000);
    const context = await browser.newContext({ extraHTTPHeaders: {} });
    try {
      const page = await context.newPage();
      await rehearseTemplate(page, info);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Synthetic Indigo Scarf");
    } finally {
      await context.close();
    }
  });
});
