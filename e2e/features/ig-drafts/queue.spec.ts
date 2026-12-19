import { createHash } from "node:crypto";
import { expect } from "@playwright/test";
import { later, moduleTest, names, open, type AcceptanceFixture } from "../../support/acceptance";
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
  const approved = page.getByRole("row").filter({ hasText: fixture.id("draft1") });
  await expect(approved.getByRole("link", { name: names("Instagram 操作")[2] })).toBeVisible();
  await expect(page.getByRole("button", { name: names("Instagram 操作")[3] })).toBeVisible();
  const url = draftsPath + "/" + fixture.id("draft1") + "/download";
  expect((await page.request.head(url)).status()).toBe(405);
  await checkPage(page, info, errors);
  const invalidRange = await page.request.get(url, { headers: { Range: "bytes=4194304-" } });
  expect(invalidRange.status()).toBe(416);
  const partialFirst = await page.request.get(url, { headers: { Range: "bytes=0-0" } });
  expect(partialFirst.status()).toBe(409);
  expect((await page.request.post(url.replace("/download", "/register"))).status()).toBe(409);
  expect(await fixture.state()).toMatchObject({ drafts: [expect.objectContaining({ status: "approved" }), expect.anything()] });
  const original = await page.request.get(url);
  expect(original.status()).toBe(200);
  const archive = await original.body();
  const resumed = await page.request.get(url, {
    headers: { Range: "bytes=64-", "If-Range": original.headers().etag ?? "missing-etag" },
  });
  expect(resumed.status()).toBe(206);
  expect(resumed.headers()["content-range"]).toBe(`bytes 64-${archive.length - 1}/${archive.length}`);
  expect(await resumed.body()).toEqual(archive.subarray(64));
  const retried = await page.request.get(url);
  expect(retried.status()).toBe(200);
  expect(retried.headers()["content-type"]).toContain("application/zip");
  expect(await retried.body()).toEqual(archive);
  await page.reload();
  const exported = page.getByRole("row").filter({ hasText: fixture.id("draft1") });
  await expect(exported.getByRole("link", { name: names("Instagram 操作")[2] })).toBeVisible();
});

test("the console resumes an interrupted download with the received bytes", async ({ page, seed }) => {
  const fixture = await seed({ drafts: ["approved", "approved"] });
  await fixture.signIn(page.request, "admin");
  await open(page, "/admin/instagram");
  const linkFor = (id: string) => page.getByRole("row").filter({ hasText: id })
    .getByRole("link", { name: names("Instagram 操作")[2] });
  const firstId = fixture.id("draft1");
  const link = linkFor(firstId);
  await page.evaluate(() => {
    const fetchPack = window.fetch;
    window.fetch = async (input, init) => {
      const response = await fetchPack(input, init);
      if (typeof input !== "string" || !input.endsWith("/download") || !response.ok) return response;
      window.fetch = fetchPack;
      const archive = await response.arrayBuffer();
      let sentPrefix = false;
      const body = new ReadableStream({
        pull(controller) {
          if (sentPrefix) controller.error(new Error("Synthetic download interruption"));
          else controller.enqueue(new Uint8Array(archive, 0, 64));
          sentPrefix = true;
        },
      }, { highWaterMark: 0 });
      return new Response(body, { headers: response.headers, status: response.status });
    };
  });

  await link.click();
  await expect(page.getByRole("status")).toContainText("The draft request could not be completed.");
  await Promise.all([page.waitForEvent("download"), linkFor(fixture.id("draft2")).click()]);
  const target = (url: URL) => url.pathname === draftsPath + "/" + firstId + "/download";
  await page.route(target, (route) => route.fulfill({ status: 409, json: { code: "image_unavailable" } }), { times: 1 });
  await link.click();
  await expect(page.getByRole("status")).toContainText("The draft request could not be completed.");

  const [response, download] = await Promise.all([
    page.waitForResponse((result) => result.url().endsWith("/download") && result.status() === 206),
    page.waitForEvent("download"),
    link.click(),
  ]);
  expect(response.request().headers().range).toBe("bytes=64-");
  expect(response.request().headers()["if-range"]).toBe(response.headers().etag);
  const file = await download.createReadStream();
  const chunks: Uint8Array[] = [];
  for await (const chunk of file) chunks.push(chunk);
  const archive = Buffer.concat(chunks);
  expect(archive.subarray(0, 4)).toEqual(Buffer.from("504b0304", "hex"));
  expect(archive.length).toBe(Number(response.headers()["content-range"]?.split("/")[1]));
  expect('"' + createHash("sha256").update(archive).digest("hex") + '"').toBe(response.headers().etag);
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
  const state = await fixture.state<{
    drafts: { status: string }[];
    tasks: { status: string; attempts: number }[];
    mockCreateDraftCalls: number;
    mockPublishCalls: number;
  }>();
  expect(state.tasks).toEqual([expect.objectContaining({ status: "succeeded", attempts: 1 })]);
  expect(state.drafts).toEqual([expect.objectContaining({ status: "pending" })]);
  expect(state.mockCreateDraftCalls).toBe(1);
  expect(state.mockPublishCalls).toBe(0);
});

async function withdraw(fixture: AcceptanceFixture, draftId: string, source: "image" | "caption") {
  const response = await fixture.request.patch(fixture.path, {
    headers: fixture.headers, data: { withdraw: { draftId, source } },
  });
  expect(response.status()).toBe(204);
}

test("withdrawn sources block approval and download while exported drafts can be registered", async ({ page, seed }, info) => {
  const fixture = await seed({ regionalDrafts: [
    { status: "pending", region: "latam", language: "es" },
    { status: "approved", region: "me", language: "ar" },
    { status: "approved", region: "latam", language: "en" },
  ] });
  await fixture.signIn(page.request, "admin");
  const errors = pageErrors(page);
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await open(page, "/admin/instagram");
  const pending = fixture.id("draft1");
  const approved = fixture.id("draft2");
  const exported = fixture.id("draft3");
  const row = (id: string) => page.getByRole("row").filter({ hasText: id });
  for (const [id, region, caption, lang] of [
    [pending, "Latin America", "Tejido teñido con índigo.", "es"],
    [approved, "Middle East", "نسيج مصبوغ بالنيلة.", "ar"],
    [exported, "Latin America", "Hand-dyed indigo textile.", "en"],
  ] as const) {
    await expect(row(id).getByText(region, { exact: true })).toBeVisible();
    await expect(row(id).getByText(caption, { exact: false })).toHaveAttribute("lang", lang);
  }
  await checkPage(page, info, errors);

  const url = (id: string, action: string) => draftsPath + "/" + id + "/" + action;
  const register = (id: string) => page.request.post(url(id, "register"));
  const download = (id: string) => page.request.get(url(id, "download"));
  expect((await download(exported)).status()).toBe(200);
  await withdraw(fixture, pending, "caption");
  await withdraw(fixture, approved, "image");
  await withdraw(fixture, exported, "caption");
  await withdraw(fixture, exported, "image");
  const blocked = [
    await page.request.post(url(pending, "approve")), await download(approved), await download(exported),
  ];
  for (const response of blocked) {
    expect(response.status()).toBe(409);
    expect(await response.json()).toEqual({ code: "content_unavailable" });
  }
  expect((await register(approved)).status()).toBe(409);
  await page.reload();
  await row(exported).getByRole("button", { name: names("Instagram 操作")[3], exact: true }).click();
  await expect(row(exported)).toContainText("Registered as published");
  expect(await fixture.state()).toMatchObject({ registrations: [{ draftId: exported }], mockPublishCalls: 0 });
});

test("generation faults reach the mock on every retry and stay within the run", async ({ page, seed }) => {
  const failed = await seed();
  const healthy = await seed();
  await failed.control({ fault: { adapter: "instagram", mode: "always-fail" } });
  for (const fixture of [failed, healthy]) {
    await fixture.signIn(page.request, "admin");
    expect((await page.request.post(draftsPath + "/generate")).status()).toBe(202);
  }
  for (const minute of [0, 5, 15, 30]) {
    await failed.control({ clock: later(minute), runJobs: "instagram.generate" });
  }
  await healthy.control({ runJobs: "instagram.generate" });
  expect(await failed.state()).toMatchObject({
    drafts: [], mockCreateDraftCalls: 3, mockPublishCalls: 0,
    tasks: [expect.objectContaining({ attempts: 3, status: "failed" })],
    outbox: [{ kind: "instagram_generation_failed" }],
  });
  expect(await healthy.state()).toMatchObject({
    drafts: [expect.objectContaining({ status: "pending" })], mockCreateDraftCalls: 1, mockPublishCalls: 0,
    tasks: [expect.objectContaining({ attempts: 1, status: "succeeded" })],
  });
});
