import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { later, moduleTest, open } from "../../support/acceptance";

const test = moduleTest("content-library");
const api = "/api/admin/library";

test("generation deduplicates a regional topic and leaves the example in draft", async ({ page, request, seed }) => {
  const fixture = await seed();
  await fixture.signIn(page.request, "admin");
  const submit = (topic: string) => page.request.post(api + "/generate", {
    data: { prompt: "Example · Synthetic geometric pattern", region: "eu", topic },
  });
  const [first, retry] = await Promise.all([submit("Example rings"), submit("Ｅｘａｍｐｌｅ rings")]);
  expect(first.status()).toBe(202);
  expect(retry.status()).toBe(202);
  expect(await retry.json()).toEqual(await first.json());
  await fixture.control({ clock: later(5), runJobs: "library.generate" });

  const state = await fixture.state<{ samples: { imageRoute: string }[] }>();
  expect(state).toMatchObject({
    samples: [{ status: "draft" }], tasks: [{ status: "succeeded", attempts: 1 }], outbox: [],
  });
  const image = state.samples[0]?.imageRoute ?? "";
  expect(image).toMatch(/^\/api\/library\//);
  expect((await request.get(image)).status()).toBe(404);
  expect((await page.request.get(image)).status()).toBe(404);
});

test("admin library is accessible and scoped to its fixture", async ({ page, request, seed }, info) => {
  const fixture = await seed();
  await fixture.signIn(page.request, "admin");
  await fixture.signIn(request, "maker-a");
  const blocked = await request.post(api + "/generate", { data: { prompt: "Example", region: "eu" } });
  expect(blocked.status()).toBe(404);
  expect((await request.get("/admin/library")).status()).toBe(404);

  const exceptions: string[] = [];
  page.on("pageerror", (error) => exceptions.push(error.message));
  page.on("console", (event) => {
    if (event.type() === "error") exceptions.push(event.text());
  });
  await open(page, "/admin/library");
  await page.getByRole("button", { name: "New sample", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Title", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(audit.violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([]);
  expect(exceptions).toEqual([]);
  await info.attach("Library screenshot", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
});

test("regional copy requires both a confirmed back translation and an approved selling point", async ({ page, seed }) => {
  const fixture = await seed();
  await fixture.signIn(page.request, "admin");
  const draft = await page.request.post(api + "/copy", { data: {
    region: "latam", locale: "es", type: "tagline", text: "Ejemplo · Teñido a mano", source: "Example",
    backTranslation: "示例 · 手工染色",
  } });
  expect(draft.status()).toBe(201);
  const { id } = await draft.json();
  const publish = () => page.request.post(api + "/copy/" + id + "/publish");
  expect(await (await publish()).json()).toMatchObject({ code: "back_translation_required" });
  expect((await page.request.post(api + "/copy/" + id + "/confirm")).status()).toBe(204);
  expect(await (await publish()).json()).toMatchObject({ code: "selling_points_required" });

  const point = await page.request.post(api + "/copy", { data: {
    region: "latam", locale: "en", type: "sellingPoint", text: "Example · Dyed by hand", source: "Example",
  } });
  expect(point.status()).toBe(201);
  const sellingPoint = await point.json();
  expect((await page.request.post(api + "/copy/" + sellingPoint.id + "/publish")).status()).toBe(204);
  expect((await publish()).status()).toBe(204);
  expect(await fixture.state()).toMatchObject({ copy: expect.arrayContaining([
    expect.objectContaining({ locale: "es", status: "approved", backTranslationConfirmed: true }),
  ]) });
});
