import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { type Page, expect, test } from "@playwright/test";
import { moduleTest, names, open, acceptance } from "../support/acceptance";
import { checkPage, pageErrors } from "../support/assertions";

const write = moduleTest("customize");
const image = "e2e/fixtures/10-large-indigo-pattern.png";
const uploadName = names("定制入口")[1];
const createName = names("预览")[0];
const previewName = names("预览")[1];
type PreviewState = {
  uploads: { id: string; mediaRoute: string }[];
  previews: { id: string; imageRoute: string }[];
  jobs: { id: string; status: string; attempts: number }[];
};
async function selectUpload(page: Page, path: string) {
  const file = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: uploadName, exact: true }).click();
  await (await file).setFiles(path);
}

acceptance("customize", () => {
  test("customize:preview", async ({ page }, info) => {
    const errors = pageErrors(page);
    await page.goto("/eu/customize");
    await page.getByRole("button", { name: names("定制入口")[0], exact: true }).click();
    await page.getByRole("button", { name: /rings/i }).first().click();
    await page.getByRole("button", { name: createName, exact: true }).click();
    const preview = page.getByRole("img", { name: previewName, exact: true });
    await expect(preview).toBeVisible();
    const src = await preview.getAttribute("src");
    expect(src).toBeTruthy();
    await page.reload();
    await expect(preview).toHaveAttribute("src", src ?? "");
    await expect(page.getByText(/illustration only/i)).toBeVisible();
    await checkPage(page, info, errors);
  });

  write("customize:large-upload", async ({ page, seed }, info) => {
    write.setTimeout(30_000);
    const fixture = await seed();
    await fixture.signIn(page.request, "buyer-a");
    await open(page, "/eu/customize");
    const errors = pageErrors(page);
    // Pad an unchanged copy after PNG IEND to exercise exactly 12 MB of transport.
    const input = await readFile(image);
    const directory = info.outputPath("upload");
    await mkdir(directory, { recursive: true });
    const path = info.outputPath("upload", "large.png");
    await writeFile(path, Buffer.concat([input, Buffer.alloc(12_000_000 - input.length)]));
    try {
      const start = performance.now();
      await selectUpload(page, path);
      await page.getByRole("button", { name: createName, exact: true }).click();
      const preview = page.getByRole("img", { name: previewName, exact: true });
      await expect(preview).toBeVisible({ timeout: 10_000 });
      expect(performance.now() - start).toBeLessThanOrEqual(10_000);
      const state = await fixture.state<PreviewState>();
      expect(state.uploads).toHaveLength(1);
      expect(state.previews).toHaveLength(1);
      await page.reload();
      await expect(preview).toHaveAttribute("src", state.previews[0]?.imageRoute ?? "missing");
      await checkPage(page, info, errors);
      await fixture.signIn(page.request, "admin");
      await open(page, "/debug");
      expect(state.jobs).toHaveLength(1);
      await expect(page.getByText(state.jobs[0]?.id ?? "missing", { exact: false })).toBeVisible();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  write("customize:upload-idempotency", async ({ page, seed }) => {
    const fixture = await seed();
    await fixture.signIn(page.request, "buyer-a");
    await open(page, "/eu/customize");
    await selectUpload(page, image);
    await expect(page.getByRole("button", { name: createName, exact: true })).toBeEnabled();
    const before = await fixture.state<PreviewState>();
    expect(before.uploads).toHaveLength(1);
    await page.reload();
    await selectUpload(page, image);
    await expect(page.getByRole("button", { name: createName, exact: true })).toBeEnabled();
    expect((await fixture.state<PreviewState>()).uploads).toEqual(before.uploads);
  });

  write("customize:retry-limit", async ({ page, seed }) => {
    const fixture = await seed({ previewSource: "upload" });
    await fixture.control({ fault: { adapter: "preview", mode: "always-fail" } });
    await fixture.signIn(page.request, "buyer-a");
    await open(page, "/eu/customize");
    await page.getByRole("button", { name: createName, exact: true }).click();
    const [message, retry] = names("预览失败");
    await expect(page.getByText(message ?? "", { exact: true })).toBeVisible();
    for (let attempt = 1; attempt < 3; attempt++) {
      await page.getByRole("button", { name: retry, exact: true }).click();
      await expect(page.getByText(message ?? "", { exact: true })).toBeVisible();
    }
    await expect(page.getByRole("button", { name: retry, exact: true })).not.toBeEnabled();
    const state = await fixture.state<PreviewState>();
    expect(state.previews).toHaveLength(0);
    expect(state.jobs).toEqual([{ id: expect.any(String), status: "failed", attempts: 3 }]);
    await fixture.signIn(page.request, "admin");
    await open(page, "/debug");
    await expect(page.getByText(state.jobs[0]?.id ?? "missing", { exact: false })).toContainText("failed");
  });

  write("customize:daily-limit", async ({ page, seed }) => {
    const fixture = await seed({ previewLimit: 1, previewSource: "upload" });
    await fixture.signIn(page.request, "buyer-a");
    await open(page, "/eu/customize");
    await page.getByRole("button", { name: createName, exact: true }).click();
    await expect(page.getByRole("img", { name: previewName, exact: true })).toBeVisible();
    await selectUpload(page, "e2e/fixtures/01-dawn-hills.jpg");
    await page.getByRole("button", { name: createName, exact: true }).click();
    await expect(page.getByText(names("预览限次")[0] ?? "", { exact: true })).toBeVisible();
    const state = await fixture.state<PreviewState>();
    expect(state.previews).toHaveLength(1);
    expect(state.jobs).toHaveLength(1);
  });

  write("customize:moderation-toggle", async ({ page, seed }) => {
    const fixture = await seed({ moderation: true, previewSource: "upload" });
    await fixture.control({ fault: { adapter: "moderation", mode: "uncertain" } });
    await fixture.signIn(page.request, "buyer-a");
    await open(page, "/eu/customize");
    await page.getByRole("button", { name: createName, exact: true }).click();
    await expect(page.getByText(names("人工确认")[0] ?? "", { exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: previewName, exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: names("定制入口")[0], exact: true })).toBeEnabled();
    expect((await fixture.state<PreviewState>()).previews).toHaveLength(0);
    const off = await seed({ moderation: false, previewSource: "upload" });
    await off.control({ fault: { adapter: "moderation", mode: "uncertain" } });
    await off.signIn(page.request, "buyer-a");
    await open(page, "/eu/customize");
    await page.getByRole("button", { name: createName, exact: true }).click();
    await expect(page.getByRole("img", { name: previewName, exact: true })).toBeVisible();
    expect((await off.state<PreviewState>()).previews).toHaveLength(1);
  });

  write("customize:private-media", async ({ page, request, seed }) => {
    const fixture = await seed({ previewSource: "upload" });
    await fixture.signIn(page.request, "buyer-a");
    await open(page, "/eu/customize");
    await page.getByRole("button", { name: createName, exact: true }).click();
    await expect(page.getByRole("img", { name: previewName, exact: true })).toBeVisible();
    const state = await fixture.state<PreviewState>();
    expect(state.uploads).toHaveLength(1);
    expect(state.previews).toHaveLength(1);
    const paths = [state.uploads[0]?.mediaRoute, state.previews[0]?.imageRoute];
    for (const path of paths) {
      expect(path).toMatch(/^\/api\/customize\//);
      const owner = await page.request.get(path ?? "", { maxRedirects: 0 });
      expect(owner.status()).toBe(200);
      expect(owner.headers()["content-type"]).toMatch(/^image\//);
      const guest = await request.get(path ?? "", { maxRedirects: 0 });
      expect(guest.status()).toBe(404);
      expect(guest.headers().location).toBeUndefined();
    }
  });
});
