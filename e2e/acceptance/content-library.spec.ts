import { execFileSync } from "node:child_process";
import { rm } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { json, later, moduleTest, names, open, acceptance } from "../support/acceptance";
import { delivered } from "../support/delivered";

const write = moduleTest("content-library");
const library = "/api/admin/library";
type Sample = { id: string; title: string; status: string; imageRoute: string };
type LibraryState = {
  samples: Sample[];
  copy: { locale: string; status: string; backTranslationConfirmed: boolean }[];
  tasks: { status: string; attempts: number }[];
  audit: { kind: string; subjectId: string }[];
  outbox: { kind: string }[];
};

acceptance("content-library", () => {
  test("content-library:approval", async ({ request }) => {
    const result = await request.get("/api/library/samples?region=eu");
    expect(result.status()).toBe(200);
    const samples: { status: string; imageRoute: string }[] = await result.json();
    expect(samples.length).toBeGreaterThan(0);
    for (const sample of samples) {
      expect(sample.status).toBe("approved");
      expect(sample.imageRoute).toMatch(/^\/(?!\/)/);
      expect((await request.get(sample.imageRoute, { maxRedirects: 0 })).ok()).toBe(true);
    }
  });

  write("content-library:sample-lifecycle", async ({ page, request, seed }) => {
    const fixture = await seed();
    await fixture.signIn(page.request, "admin");
    await fixture.signIn(request, "guest");
    await open(page, "/admin/library");
    const [create, approve, withdraw] = names("样图库操作");
    const title = "Synthetic sample " + fixture.identity.runId;
    await page.getByRole("button", { name: create, exact: true }).click();
    await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
    await page.getByLabel("Image", { exact: true }).setInputFiles("e2e/fixtures/03-resist-circles.png");
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    const row = page.getByRole("row").filter({ hasText: title });
    await expect(row).toBeVisible();
    const draft = (await fixture.state<LibraryState>()).samples[0];
    expect(draft).toMatchObject({ title, status: "draft", imageRoute: expect.stringMatching(/^\/api\/library\//) });
    if (!draft) throw new Error("Missing persisted draft");
    const publicList = async () => json<Sample[]>(await request.get("/api/library/samples?region=eu"));
    expect((await request.get(draft.imageRoute)).status()).toBe(404);
    expect(await publicList()).not.toEqual(expect.arrayContaining([expect.objectContaining({ title })]));
    await row.getByRole("button", { name: approve, exact: true }).click();
    await expect(row).toContainText("Approved");
    const publicImage = await request.get(draft.imageRoute, { maxRedirects: 0 });
    expect(publicImage.status()).toBe(200);
    expect(publicImage.headers()["content-type"]).toMatch(/^image\//);
    expect(await publicList()).toEqual(expect.arrayContaining([expect.objectContaining({ title, status: "approved" })]));
    await open(page, "/eu/how-it-works");
    await expect(page.getByRole("link", { name: title, exact: true })).toBeVisible();
    if (delivered("customize")) {
      await open(page, "/eu/customize");
      await page.getByRole("button", { name: names("定制入口")[0], exact: true }).click();
      await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
    }
    await open(page, "/admin/library");
    await row.getByRole("button", { name: withdraw, exact: true }).click();
    await expect(row).toContainText("Withdrawn");
    expect((await request.get(draft.imageRoute)).status()).toBe(404);
    expect(await publicList()).not.toEqual(expect.arrayContaining([expect.objectContaining({ title })]));
    expect(await fixture.state<LibraryState>()).toMatchObject({
      samples: [{ id: draft.id, status: "withdrawn" }],
      audit: expect.arrayContaining([expect.objectContaining({ kind: "sample_withdrawn", subjectId: draft.id })]),
    });
  });

  write("content-library:banned-prompt", async ({ page, seed }) => {
    const fixture = await seed({ bannedTerm: "fixture-forbidden" });
    await fixture.signIn(page.request, "admin");
    const result = await page.request.post(library + "/generate", { data: { prompt: "fixture-forbidden pattern", region: "eu" } });
    expect(await json(result, 422)).toMatchObject({ code: "banned_prompt", message: expect.stringMatching(/rewrite/i) });
    expect(await fixture.state<LibraryState>()).toMatchObject({ samples: [], tasks: [] });
  });

  write("content-library:back-translation", async ({ page, seed }) => {
    const fixture = await seed({ copy: ["es", "ar"] });
    await fixture.signIn(page.request, "admin");
    for (const locale of ["es", "ar"]) {
      const response = await page.request.post(library + "/copy/" + fixture.id(locale) + "/publish");
      expect(await json(response, 422)).toMatchObject({ code: "back_translation_required" });
    }
    const { copy } = await fixture.state<LibraryState>();
    expect(copy).toEqual(expect.arrayContaining(["es", "ar"].map((locale) =>
      expect.objectContaining({ locale, status: "draft", backTranslationConfirmed: false }))));
    expect(copy).toHaveLength(2);
  });

  write("content-library:generation-failure", async ({ page, seed }) => {
    const fixture = await seed();
    await fixture.control({ fault: { adapter: "image-gen", mode: "always-fail" } });
    await fixture.signIn(page.request, "admin");
    expect((await page.request.post(library + "/generate", { data: { prompt: "Synthetic indigo rings", region: "eu" } })).status()).toBe(202);
    for (const minute of [0, 5, 15, 30]) await fixture.control({ clock: later(minute), runJobs: "library.generate" });
    const state = await fixture.state<LibraryState>();
    expect(state.tasks).toEqual([expect.objectContaining({ attempts: 3, status: "failed" })]);
    expect(state.samples).toEqual([]);
    expect(state.outbox).toEqual([expect.objectContaining({ kind: "sample_generation_failed" })]);
  });

  test("content-library:offline-archive", async ({ page }, info) => {
    const { randomUUID } = await import("node:crypto");
    const run = "e2e-" + randomUUID();
    const directory = "local/meme-archive/" + run;
    try {
      for (const title of ["Synthetic rings", "Synthetic waves"]) {
        execFileSync(process.execPath, ["tools/meme-archive/cli.mjs", "add", "--run", run, "--title", title,
          "--image", "e2e/fixtures/03-resist-circles.png"], { timeout: 10_000 });
      }
      execFileSync(process.execPath, ["tools/meme-archive/cli.mjs", "build", "--run", run], { timeout: 10_000 });
      expect(execFileSync("git", ["status", "--porcelain", "--untracked-files=all", "--", directory], { encoding: "utf8", timeout: 10_000 })).toBe("");
      expect(execFileSync("git", ["check-ignore", directory], { encoding: "utf8", timeout: 10_000 }).trim()).toBe(directory);
      await page.goto(pathToFileURL(process.cwd() + "/" + directory + "/index.html").href);
      for (const name of ["Synthetic rings", "Synthetic waves"]) await expect(page.getByRole("img", { name, exact: true })).toBeVisible();
    } finally {
      await rm(directory, { force: true, recursive: true });
    }
    expect(info.project.name).toMatch(/^(desktop|mobile)$/);
  });
});
