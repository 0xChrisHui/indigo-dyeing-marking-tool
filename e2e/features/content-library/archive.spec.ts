import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const cli = "tools/meme-archive/cli.mjs";

test("private archive presents two local originals and escapes record text", async ({ page }) => {
  const run = "e2e-" + randomUUID();
  const directory = "local/meme-archive/" + run;
  const titles = ["示例 · Synthetic rings", '示例 · <circle> & "waves"'];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    for (const title of titles) {
      execFileSync(process.execPath, [cli, "add", "--run", run, "--title", title, "--region", "eu",
        "--image", "e2e/fixtures/03-resist-circles.png"], { timeout: 10_000 });
    }
    execFileSync(process.execPath, [cli, "build", "--run", run], { timeout: 10_000 });
    expect(execFileSync("git", ["status", "--porcelain", "--untracked-files=all", "--", directory],
      { encoding: "utf8", timeout: 10_000 })).toBe("");
    expect(execFileSync("git", ["check-ignore", directory], { encoding: "utf8", timeout: 10_000 }).trim()).toBe(directory);

    await page.goto(pathToFileURL(resolve(directory, "index.html")).href);
    for (const title of titles) {
      const image = page.getByRole("img", { name: title, exact: true });
      await expect(image).toBeVisible();
      expect(await image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
    const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(audit.violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
});

test("private archive rejects run paths outside its directory", () => {
  const result = spawnSync(process.execPath, [cli, "build", "--run", "../example"], { timeout: 10_000 });
  expect(result.status).toBe(1);
});
