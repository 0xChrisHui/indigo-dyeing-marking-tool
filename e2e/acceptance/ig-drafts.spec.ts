import { crc32 } from "node:zlib";
import { type Page, expect, test } from "@playwright/test";
import { later, moduleTest, names, open, type AcceptanceFixture, acceptance } from "../support/acceptance";

const write = moduleTest("ig-drafts");
const ig = "/api/admin/instagram/drafts";
type IgState = {
  drafts: { id: string; status: string; caption: string }[];
  registrations: { draftId: string }[];
  mockPublishCalls: number;
  tasks: { id: string; status: string; attempts: number }[];
  outbox: { kind: string }[];
};

acceptance("ig-drafts", () => {
  test("ig-drafts:draft-pack", async ({ request }) => {
    const result = await request.get("/api/admin/instagram/drafts/fixture-pending/download");
    expect([401, 403]).toContain(result.status());
    expect(result.headers()["content-type"] ?? "").not.toContain("application/zip");
  });

async function prepare(page: Page, fixture: AcceptanceFixture) {
  await fixture.signIn(page.request, "admin");
  await open(page, "/admin/instagram");
}

function readStoredZip(bytes: Buffer) {
  const entries = new Map<string, Buffer>();
  let position = 0;
  while (position + 30 <= bytes.length && bytes.readUInt32LE(position) === 0x04034b50) {
    expect(bytes.readUInt16LE(position + 8)).toBe(0);
    const size = bytes.readUInt32LE(position + 18);
    const nameLength = bytes.readUInt16LE(position + 26);
    const dataStart = position + 30 + nameLength + bytes.readUInt16LE(position + 28);
    const data = bytes.subarray(dataStart, dataStart + size);
    expect(data.length).toBe(size);
    expect(crc32(data)).toBe(bytes.readUInt32LE(position + 14));
    entries.set(bytes.toString("utf8", position + 30, position + 30 + nameLength), data);
    position = dataStart + size;
  }
  return entries;
}

  write("ig-drafts:weekly-generation", async ({ page, seed }) => {
    const fixture = await seed();
    await prepare(page, fixture);
    await page.getByRole("button", { name: names("Instagram 操作")[0], exact: true }).click();
    await fixture.control({ runJobs: "instagram.generate" });
    await page.reload();
    await expect(page.getByRole("row").filter({ hasText: "Pending review" }).first()).toBeVisible();
    const { drafts } = await fixture.state<IgState>();
    expect(drafts.length).toBeGreaterThan(0);
    expect(new Set(drafts.map((draft) => draft.status))).toEqual(new Set(["pending"]));
  });

  write("ig-drafts:pending-blocked", async ({ page, seed }) => {
    const fixture = await seed({ drafts: ["pending"] });
    await prepare(page, fixture);
    const id = fixture.id("draft1");
    expect((await page.request.get(ig + "/" + id + "/download")).status()).toBe(409);
    expect((await page.request.post(ig + "/" + id + "/register")).status()).toBe(409);
    expect(await fixture.state<IgState>()).toMatchObject({ drafts: [{ id, status: "pending" }], registrations: [], mockPublishCalls: 0 });
  });

  write("ig-drafts:approved-zip", async ({ page, seed }) => {
    const fixture = await seed({ drafts: ["pending"] });
    await prepare(page, fixture);
    const row = page.getByRole("row").filter({ hasText: fixture.id("draft1") });
    await row.getByRole("button", { name: names("Instagram 操作")[1], exact: true }).click();
    await expect(row).toContainText("Approved");
    const result = page.waitForResponse((response) => response.url().endsWith("/" + fixture.id("draft1") + "/download"));
    await row.getByRole("link", { name: names("Instagram 操作")[2], exact: true }).click();
    const download = await result;
    expect(download.status()).toBe(200);
    expect(download.headers()["content-type"]).toContain("application/zip");
    const entries = readStoredZip(await download.body());
    const state = await fixture.state<IgState>();
    expect([...entries.keys()].sort()).toEqual(["caption.txt", "image.jpg"]);
    expect(entries.get("image.jpg")?.subarray(0, 2)).toEqual(Buffer.from([255, 216]));
    expect(entries.get("caption.txt")?.toString("utf8").trim()).toBe(state.drafts[0]?.caption);
    expect(state.drafts).toEqual([expect.objectContaining({ status: "exported" })]);
  });

  write("ig-drafts:register-once", async ({ page, seed }) => {
    const fixture = await seed({ drafts: ["exported"] });
    await prepare(page, fixture);
    const id = fixture.id("draft1");
    const path = ig + "/" + id + "/register";
    const button = page.getByRole("button", { name: names("Instagram 操作")[3], exact: true });
    await button.click();
    await expect(page.getByRole("row").filter({ hasText: id })).toContainText("Registered as published");
    const result = await page.request.post(path);
    expect(result.status()).toBe(409);
    expect(await result.json()).toMatchObject({ code: "already_registered" });
    expect(await fixture.state<IgState>()).toMatchObject({ drafts: [{ id, status: "published" }], registrations: [{ draftId: id }], mockPublishCalls: 0 });
  });

  write("ig-drafts:daily-cap", async ({ page, seed }) => {
    const fixture = await seed({ drafts: ["exported", "exported"] });
    await prepare(page, fixture);
    const first = fixture.id("draft1");
    const second = fixture.id("draft2");
    expect((await page.request.post(ig + "/" + first + "/register")).status()).toBe(200);
    const result = await page.request.post(ig + "/" + second + "/register");
    expect(result.status()).toBe(409);
    expect(await result.json()).toMatchObject({ code: "daily_limit" });
    expect(await fixture.state<IgState>()).toMatchObject({
      drafts: [{ id: first, status: "published" }, { id: second, status: "exported" }],
      registrations: [{ draftId: first }], mockPublishCalls: 0,
    });
  });

  write("ig-drafts:generation-retries", async ({ page, seed }) => {
    const fixture = await seed();
    await fixture.control({ fault: { adapter: "instagram", mode: "always-fail" } });
    await prepare(page, fixture);
    await page.getByRole("button", { name: names("Instagram 操作")[0], exact: true }).click();
    for (const minute of [0, 5, 15, 30]) await fixture.control({ clock: later(minute), runJobs: "instagram.generate" });
    const state = await fixture.state<IgState>();
    expect(state).toMatchObject({
      drafts: [], tasks: [expect.objectContaining({ attempts: 3, status: "failed" })],
      outbox: [expect.objectContaining({ kind: "instagram_generation_failed" })], mockPublishCalls: 0,
    });
    await open(page, "/debug");
    await expect(page.getByText(state.tasks[0]?.id ?? "missing", { exact: false })).toContainText(/"attempts":\s*3/);
  });
});
