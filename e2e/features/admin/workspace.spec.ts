import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { acceptance, moduleTest, open } from "../../support/acceptance";
import { cookieHeader } from "../../support/cookies";

const test = moduleTest("admin");

acceptance("admin", () => {
  test("staff workspace fits its viewport and exposes accessible controls", async ({ page, seed }) => {
    const fixture = await seed({ orders: ["in_production"], lead: true });
    await fixture.signIn(page.request, "maker-a");
    const errors: string[] = [];
    page.on("pageerror", () => errors.push("page exception"));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push("console error");
    });
    for (const path of ["/admin", "/admin/orders/" + fixture.id("order"), "/admin/settings", "/admin/leads", "/admin/withdrawals"]) {
      await open(page, path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const sizes = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, viewport: innerWidth }));
      expect(sizes.page).toBeLessThanOrEqual(sizes.viewport);
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(result.violations.map(({ id }) => id)).toEqual([]);
    }
    expect(errors).toEqual([]);
  });

  test("staff cannot ship a test order through the API", async ({ page, seed }) => {
    const fixture = await seed({ orders: ["in_production"], testOrderIndex: 1 });
    await fixture.signIn(page.request, "maker-a");
    const order = fixture.id("order");
    const response = await page.request.post("/api/admin/orders/" + order + "/ship", {
      data: { expectedVersion: 1, carrier: "Synthetic carrier", trackingNumber: "TEST-123" },
    });
    expect(response.status()).toBe(409);
    expect(await response.json()).toEqual({ code: "test_order" });
    expect(await fixture.state()).toMatchObject({
      orders: [{ id: order, state: "in_production", version: 1, isTest: true }], outbox: [],
    });
  });

  test("Semi rejects a callback still carrying the rotated guest cookie", async ({ page, seed }) => {
    const fixture = await seed({ semiSubject: "registered" });
    await fixture.signIn(page.request, "guest");
    const start = await page.request.get("/auth/semi/start", { maxRedirects: 0 });
    expect(start.status()).toBe(302);
    const authorize = await page.request.get(start.headers().location ?? "", { maxRedirects: 0 });
    expect(authorize.status()).toBe(302);
    const callback = authorize.headers().location ?? "";
    const guest = (await page.request.storageState()).cookies.find(({ name }) => name === "indigo_session");
    if (!guest) throw new Error("Missing guest session.");
    const oldCookies = await cookieHeader(page.request, "indigo_session=" + guest.value);
    expect((await page.request.get(callback, { maxRedirects: 0 })).status()).toBe(303);

    // Preserve the cookies a concurrent request would have sent before the winner rotated the session.
    const replay = await page.request.get(callback, { headers: { cookie: oldCookies }, maxRedirects: 0 });
    expect(replay.status()).toBe(400);
    expect("set-cookie" in replay.headers()).toBe(false);
    const noSession = await cookieHeader(page.request, "indigo_session=");
    expect((await page.request.get(callback, {
      headers: { cookie: noSession }, maxRedirects: 0,
    })).status()).toBe(404);
    expect(await fixture.state()).toMatchObject({ sessions: [{ actor: fixture.id("admin") }] });
  });
});
