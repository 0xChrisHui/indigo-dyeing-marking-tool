import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { json, moduleTest, names, open } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";

const write = moduleTest("customize");
const sessionCookie = "indigo_customize";
const previewName = names("预览")[1];

write("upload validation is bound to the signed owner and verifies the actual image", async ({ page, request, seed }) => {
  const fixture = await seed({ previewSource: "upload" });
  const readyPath = "/api/customize/uploads/" + fixture.id("upload");
  await fixture.signIn(page.request, "buyer-a");
  const original = await page.request.get(readyPath, { maxRedirects: 0 });
  expect(original.status()).toBe(200);
  expect(original.headers()["cache-control"]).toContain("no-store");
  expect((await request.get(readyPath, { maxRedirects: 0 })).status()).toBe(404);

  const fake = Buffer.from("synthetic text presented as a PNG");
  const intent = {
    region: "eu", bytes: fake.length, contentType: "image/png",
    digest: createHash("sha256").update(fake).digest("hex"),
  };
  const intents = "/api/customize/uploads/intent";
  expect((await page.request.post(intents, { data: { ...intent, bytes: 15 * 1024 * 1024 + 1 } })).status()).toBe(400);
  expect((await page.request.post(intents, { data: { ...intent, contentType: "image/svg+xml" } })).status()).toBe(400);
  expect((await page.request.post(intents, { data: { ...intent, region: "cn" } })).status()).toBe(400);
  const { id } = await json<{ id: string }>(await page.request.post(intents, { data: intent }));
  const path = "/api/customize/uploads/" + id;
  expect((await request.put(path + "/chunk?offset=0", { data: fake })).status()).toBe(404);
  await fixture.signIn(page.request, "buyer-b");
  expect((await page.request.get(readyPath, { maxRedirects: 0 })).status()).toBe(404);
  expect((await page.request.put(path + "/chunk?offset=0", { data: fake })).status()).toBe(404);

  await fixture.signIn(page.request, "buyer-a");
  const cookie = (await page.context().cookies()).find(({ name }) => name === sessionCookie);
  expect(cookie?.httpOnly).toBe(true);
  if (!cookie) throw new Error("Expected a signed synthetic owner session.");
  await page.context().addCookies([{ ...cookie, value: "a" + cookie.value }]);
  expect((await page.request.get(readyPath, { maxRedirects: 0 })).status()).toBe(404);
  expect((await page.request.post(path + "/complete")).status()).toBe(404);

  await fixture.signIn(page.request, "buyer-a");
  expect((await page.request.put(path + "/chunk?offset=0", { data: fake })).status()).toBe(204);
  expect((await page.request.post(path + "/complete")).status()).toBe(422);
  expect((await page.request.get(path, { maxRedirects: 0 })).status()).toBe(404);
  expect((await fixture.state<{ uploads: unknown[] }>()).uploads).toHaveLength(1);
});

test("Middle East preview works in both orientations and China is sample-only", async ({ page }, info) => {
  const errors = pageErrors(page);
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/me/customize");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.getByRole("button", { name: names("定制入口")[0], exact: true }).click();
  await page.getByRole("button", { name: /indigo rings/i }).click();
  await page.getByRole("button", { name: names("预览")[0], exact: true }).click();
  const preview = page.getByRole("img", { name: previewName, exact: true });
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute("src", /^\/api\/customize\/previews\/[0-9a-f-]{36}$/);
  await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole("link", { name: names("继续下单")[0], exact: true })).toHaveAttribute("href", /^\/me\/checkout\?previewId=/);
  await checkPage(page, info, errors);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(preview).toBeVisible();
  await checkPage(page, info, errors);
  expect(consoleErrors).toEqual([]);

  await open(page, "/cn/customize");
  await expect(page.getByRole("button", { name: names("定制入口", "zh")[0], exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: names("定制入口", "zh")[1], exact: true })).toHaveCount(0);
});
