import { expect } from "@playwright/test";
import { moduleTest, names, open } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";

const test = moduleTest("ig-drafts");
const draftsPath = "/api/admin/instagram/drafts";

test("the queue is usable and HEAD leaves an approved pack available", async ({ page, seed }, info) => {
  const fixture = await seed({ drafts: ["approved", "exported"] });
  await fixture.signIn(page.request, "admin");
  const errors = pageErrors(page);
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await open(page, "/admin/instagram");
  await expect(page.getByRole("heading", { name: "Instagram" })).toBeVisible();
  const image = page.getByRole("img", { name: "Approved sample design" }).first();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole("link", { name: names("Instagram 操作")[2] })).toBeVisible();
  await expect(page.getByRole("button", { name: names("Instagram 操作")[3] })).toBeVisible();
  const url = draftsPath + "/" + fixture.id("draft1") + "/download";
  expect((await page.request.head(url)).status()).toBe(405);
  await checkPage(page, info, errors);
  expect((await page.request.get(url)).status()).toBe(200);
});

test("parallel registrations enforce the daily cap within each run", async ({ page, seed }) => {
  const first = await seed({ drafts: ["exported", "exported"] });
  const second = await seed({ drafts: ["exported"] });
  await first.signIn(page.request, "admin");
  const register = (id: string) => page.request.post(draftsPath + "/" + id + "/register");
  expect((await register(second.id("draft1"))).status()).toBe(404);
  const results = await Promise.all([register(first.id("draft1")), register(first.id("draft2"))]);
  expect(results.map((response) => response.status()).sort()).toEqual([200, 409]);
  const rejected = results.find((response) => response.status() === 409);
  expect(await rejected?.json()).toEqual({ code: "daily_limit" });

  await second.signIn(page.request, "maker-a");
  expect((await register(second.id("draft1"))).status()).toBe(403);
  await second.signIn(page.request, "admin");
  expect((await register(second.id("draft1"))).status()).toBe(200);
});

test("repeated weekly generation uses one task and one pending batch", async ({ page, seed }) => {
  const fixture = await seed();
  await fixture.signIn(page.request, "admin");
  const queue = () => page.request.post(draftsPath + "/generate");
  const [first, second] = await Promise.all([queue(), queue()]);
  expect(first.status()).toBe(202);
  expect(second.status()).toBe(202);
  expect(await first.json()).toEqual(await second.json());
  await fixture.control({ runJobs: "instagram.generate" });
  await fixture.control({ runJobs: "instagram.generate" });
  const state = await fixture.state<{ drafts: { status: string }[]; tasks: { status: string; attempts: number }[] }>();
  expect(state.tasks).toEqual([expect.objectContaining({ status: "succeeded", attempts: 1 })]);
  expect(state.drafts).toEqual([expect.objectContaining({ status: "pending" })]);
});
