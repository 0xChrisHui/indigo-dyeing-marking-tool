import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { json, later, moduleTest, names, open, type AcceptanceFixture, type Actor, acceptance } from "../support/acceptance";
import { actors, adminMatrix } from "../support/admin-matrix";
import { cookieHeader } from "../support/cookies";

const write = moduleTest("admin");
const orders = "/api/admin/orders";
const settings = "/api/admin/settings";
const sampleAddress = { recipient: "Synthetic recipient", phone: "15353000580", address: "Synthetic delivery point" };
type AdminOrder = {
  id: string; state: string; version: number; isTest: boolean; product: string; size: string;
  address?: typeof sampleAddress; mediaRoute: string; previewRoute: string;
};
type AdminState = {
  orders: AdminOrder[];
  audit: { actor: string; at: string; from: string; to: string; kind: string }[];
  outbox: { kind: string; orderId: string; trackingNumber?: string }[];
  settings: { cnShippingFlat: number; usdToCny: number; shippingRates: { US: number } };
  leads: { id: string; deletedAt: string | null }[];
  withdrawals: { status: string; uploadId: string; physicallyDeleted: boolean }[];
  sessions: { actor: string }[];
};
async function login(page: Page, fixture: AcceptanceFixture, actor: Actor, path = "/admin") {
  await fixture.signIn(page.request, actor);
  await open(page, path);
}

acceptance("admin", () => {
  test("admin:guest-denied", async ({ request }) => {
    for (const path of ["/admin/orders", "/api/admin/orders", "/api/admin/settings"]) {
      const result = await request.get(path, { maxRedirects: 0 });
      expect(path.startsWith("/api/") ? [401, 403] : [401, 403, 404]).toContain(result.status());
    }
  });

async function assertNoSession(request: APIRequestContext, fixture: AcceptanceFixture) {
  const response = await request.get(orders, { maxRedirects: 0 });
  expect([401, 403, 404]).toContain(response.status());
  expect((await fixture.state<AdminState>()).sessions).toEqual([]);
}

async function startSemi(request: APIRequestContext, fixture: AcceptanceFixture) {
  await fixture.signIn(request, "guest");
  const start = await request.get("/auth/semi/start", { maxRedirects: 0 });
  expect(start.status()).toBe(302);
  const location = start.headers().location ?? "";
  const target = new URL(location, fixture.identity.origin);
  expect(target.origin).toBe(fixture.identity.origin);
  expect(target.pathname).toBe(fixture.path + "/semi/authorize");
  expect(target.searchParams.get("code_challenge_method")).toBe("S256");
  expect(target.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(target.searchParams.get("state")).toBeTruthy();
  const authorize = await request.get(location, { maxRedirects: 0 });
  expect(authorize.status()).toBe(302);
  const callback = new URL(authorize.headers().location ?? "", fixture.identity.origin);
  expect(callback.origin).toBe(fixture.identity.origin);
  expect(callback.pathname).toBe("/auth/semi/callback");
  expect(callback.searchParams.get("state")).toBe(target.searchParams.get("state"));
  expect(callback.searchParams.get("code")).toBeTruthy();
  return callback;
}


  write("admin:order-data-visibility", async ({ page, seed }) => {
    const fixture = await seed({ orders: ["paid", "in_production"] });
    for (const actor of ["maker-a", "maker-b", "admin"] as const) {
      await login(page, fixture, actor, "/admin/orders");
      for (const [key, state] of [["order", "paid"], ["order2", "in_production"]] as const) {
        const id = fixture.id(key);
        const order = await json<AdminOrder>(await page.request.get(orders + "/" + id));
        expect(order).toMatchObject({ id, state, product: "scarf", size: "standard", mediaRoute: expect.stringMatching(/^\/api\//) });
        const media = await page.request.get(order.mediaRoute, { maxRedirects: 0 });
        expect(media.status()).toBe(200);
        expect(media.headers()["content-type"]).toMatch(/^image\//);
        // 2026-11-30 maintainer decision: makers see exactly what the admin sees, payment and address included.
        expect(order).toMatchObject({ address: sampleAddress, payment: { amount: 18800 } });
      }
    }
  });

  write("admin:concurrent-update", async ({ browser, page, seed }) => {
    const fixture = await seed({ orders: ["in_production"] });
    const id = fixture.id("order");
    const path = "/admin/orders/" + id;
    const second = await browser.newContext();
    try {
      const other = await second.newPage();
      await login(page, fixture, "admin", path);
      await login(other, fixture, "maker-a", path);
      for (const tab of [page, other]) {
        await tab.getByRole("textbox", { name: names("后台国内发货")[0], exact: true }).fill("Synthetic carrier");
        await tab.getByRole("textbox", { name: names("后台国内发货")[1], exact: true }).fill("TEST-123");
      }
      await page.getByRole("button", { name: names("订单操作")[0], exact: true }).click();
      await expect(page.getByRole("status")).toContainText(/shipped/i);
      const stale = other.waitForResponse((response) => response.url().endsWith(orders + "/" + id + "/ship"));
      await other.getByRole("button", { name: names("订单操作")[0], exact: true }).click();
      expect((await stale).status()).toBe(409);
      await expect(other.getByText(names("并发提示")[0] ?? "", { exact: true })).toBeVisible();
      const state = await fixture.state<AdminState>();
      expect(state.orders).toEqual([expect.objectContaining({ state: "shipped", version: 2 })]);
      expect(state.audit.filter((event) => event.kind === "order_transition")).toEqual([expect.objectContaining({
        actor: fixture.id("admin"), at: later(0), from: "in_production", to: "shipped",
      })]);
    } finally {
      await second.close();
    }
  });

  write("admin:shipping-audit", async ({ page, seed }) => {
    const fixture = await seed();
    await login(page, fixture, "admin", "/admin/settings");
    const before = await fixture.state<AdminState>();
    const rate = before.settings.shippingRates.US + 100;
    await page.getByRole("spinbutton", { name: "US shipping cents per kg", exact: true }).fill(String(rate));
    await page.getByRole("button", { name: names("订单操作")[1], exact: true }).click();
    await expect(page.getByRole("status")).toContainText(/saved/i);
    const after = await fixture.state<AdminState>();
    expect(after.settings.shippingRates.US).toBe(rate);
    expect(after.audit).toHaveLength(before.audit.length + 1);
    expect(after.audit.at(-1)).toMatchObject({ actor: fixture.id("admin"), kind: "shipping_rate_updated" });
    // A maker changes it like the admin, and the audit entry names the maker, not the admin.
    await fixture.signIn(page.request, "maker-a");
    const makerRate = rate + 100;
    expect((await page.request.patch(settings + "/shipping-rates/US", { data: { centsPerKg: makerRate } })).status()).toBe(200);
    const afterMaker = await fixture.state<AdminState>();
    expect(afterMaker.settings.shippingRates.US).toBe(makerRate);
    expect(afterMaker.audit).toHaveLength(after.audit.length + 1);
    expect(afterMaker.audit.at(-1)).toMatchObject({ kind: "shipping_rate_updated" });
    expect(afterMaker.audit.at(-1)?.actor).toBeTruthy();
    expect(afterMaker.audit.at(-1)?.actor).not.toBe(fixture.id("admin"));
    // A buyer may not.
    await fixture.signIn(page.request, "buyer-a");
    expect([403, 404]).toContain((await page.request.patch(settings + "/shipping-rates/US", { data: { centsPerKg: makerRate + 100 } })).status());
    expect(await fixture.state<AdminState>()).toMatchObject({ settings: afterMaker.settings, audit: afterMaker.audit });
  });

  write("admin:private-forwarder", async ({ page, request, seed }) => {
    const fixture = await seed();
    await login(page, fixture, "admin");
    await expect(page.getByRole("region", { name: "Freight forwarder", exact: true })).toBeVisible();
    for (const path of ["/admin", "/admin/orders", "/admin/settings", "/admin/leads", "/admin/withdrawals", "/admin/library", "/admin/instagram", "/admin/payments"]) {
      const result = await request.get(path, { maxRedirects: 0 });
      expect([401, 403, 404]).toContain(result.status());
      expect(await result.text()).not.toContain("Freight forwarder");
    }
  });

  write("admin:paid-unconfirmed-alert", async ({ seed }) => {
    const fixture = await seed({ orders: ["paid_unconfirmed"] });
    await fixture.control({ clock: later(29), runJobs: "alerts.scan" });
    expect((await fixture.state<AdminState>()).outbox).toEqual([]);
    await fixture.control({ clock: later(31), runJobs: "alerts.scan" });
    await fixture.control({ clock: later(32), runJobs: "alerts.scan" });
    const state = await fixture.state<AdminState>();
    expect(state.outbox).toEqual([expect.objectContaining({ kind: "paid_unconfirmed", orderId: fixture.id("order") })]);
    for (const value of Object.values(sampleAddress)) expect(JSON.stringify(state.outbox)).not.toContain(value);
  });

  write("admin:restore-lead", async ({ page, seed }) => {
    const fixture = await seed({ lead: true });
    await login(page, fixture, "admin", "/admin/leads");
    const id = fixture.id("lead");
    const row = page.getByRole("row").filter({ hasText: id });
    await row.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(row).toHaveCount(0);
    expect((await fixture.state<AdminState>()).leads).toEqual([{ id, deletedAt: later(0) }]);
    await fixture.control({ clock: later(29 * 1440) });
    await page.getByRole("link", { name: "Deleted leads", exact: true }).click();
    await row.getByRole("button", { name: "Restore", exact: true }).click();
    await expect(row).toHaveCount(0);
    expect((await fixture.state<AdminState>()).leads).toEqual([{ id, deletedAt: null }]);
  });

  write("admin:withdraw-media", async ({ page, request, seed }) => {
    const fixture = await seed({ orders: ["paid"], withdrawal: true });
    await fixture.signIn(request, "buyer-a");
    await login(page, fixture, "admin", "/admin/withdrawals");
    const order = (await fixture.state<AdminState>()).orders[0];
    if (!order) throw new Error("Missing synthetic order");
    const adminMedia = orders + "/" + order.id + "/media";
    for (const path of [order.mediaRoute, order.previewRoute]) expect((await request.get(path, { maxRedirects: 0 })).status()).toBe(200);
    expect((await page.request.get(adminMedia, { maxRedirects: 0 })).status()).toBe(200);
    await page.getByRole("button", { name: names("撤回处理")[0], exact: true }).click();
    await expect(page.getByRole("button", { name: names("撤回处理")[1], exact: true })).toBeVisible();
    for (const path of [order.mediaRoute, order.previewRoute]) expect((await request.get(path, { maxRedirects: 0 })).status()).toBe(404);
    expect((await page.request.get(adminMedia, { maxRedirects: 0 })).status()).toBe(404);
    expect((await fixture.state<AdminState>()).withdrawals).toEqual([{
      status: "pending_deletion_confirmation", uploadId: fixture.id("upload"), physicallyDeleted: false,
    }]);
  });

  write("admin:semi-session-rotation", async ({ page, seed }) => {
    const fixture = await seed({ semiSubject: "registered" });
    await fixture.signIn(page.request, "guest");
    await open(page, "/auth/semi");
    await expect(page.getByRole("link", { name: names("后台登录（Semi）")[0], exact: true })).toHaveAttribute("href", "/auth/semi/start");
    const callback = await startSemi(page.request, fixture);
    const before = (await page.context().cookies()).find((cookie) => cookie.name === "indigo_session")?.value;
    expect(before).toBeTruthy();
    const result = await page.request.get(callback.href, { maxRedirects: 0 });
    expect(result.status()).toBe(303);
    expect(new URL(result.headers().location ?? "", fixture.identity.origin).pathname).toBe("/admin");
    const after = (await page.context().cookies()).find((cookie) => cookie.name === "indigo_session");
    expect(after).toMatchObject({ httpOnly: true });
    expect(after?.value).toBeTruthy();
    expect(after?.value).not.toBe(before);
    const old = await page.request.get(orders, { headers: { cookie: await cookieHeader(page.request, "indigo_session=" + before) }, maxRedirects: 0 });
    expect([401, 403, 404]).toContain(old.status());
    expect((await page.request.get(orders)).status()).toBe(200);
    expect((await fixture.state<AdminState>()).sessions).toEqual([expect.objectContaining({ actor: fixture.id("admin") })]);
  });

  for (const [name, modify] of [
    ["missing-state", (url: URL) => url.searchParams.delete("state")],
    ["wrong-state", (url: URL) => url.searchParams.set("state", "invalid-fixture-state")],
    ["duplicate-state", (url: URL) => url.searchParams.append("state", url.searchParams.get("state") ?? "")],
    ["duplicate-code", (url: URL) => url.searchParams.append("code", url.searchParams.get("code") ?? "")],
  ] as const) {
    write("admin:semi-" + name, async ({ page, seed }) => {
      const fixture = await seed({ semiSubject: "registered" });
      const callback = await startSemi(page.request, fixture);
      modify(callback);
      const response = await page.request.get(callback.href, { maxRedirects: 0 });
      expect(response.status()).toBe(400);
      await assertNoSession(page.request, fixture);
    });
  }

  write("admin:semi-expired-state", async ({ page, seed }) => {
    const fixture = await seed({ semiSubject: "registered" });
    const callback = await startSemi(page.request, fixture);
    await fixture.control({ clock: later(11) });
    expect((await page.request.get(callback.href, { maxRedirects: 0 })).status()).toBe(400);
    await assertNoSession(page.request, fixture);
  });

  write("admin:semi-cross-browser", async ({ page, browser, seed }) => {
    const fixture = await seed({ semiSubject: "registered" });
    const callback = await startSemi(page.request, fixture);
    const other = await browser.newContext();
    try {
      await fixture.signIn(other.request, "guest");
      expect((await other.request.get(callback.href, { maxRedirects: 0 })).status()).toBe(400);
      await assertNoSession(other.request, fixture);
      expect((await page.request.get(callback.href, { maxRedirects: 0 })).status()).toBe(303);
      expect((await fixture.state<AdminState>()).sessions).toHaveLength(1);
    } finally {
      await other.close();
    }
  });

  write("admin:semi-replay", async ({ page, seed }) => {
    const fixture = await seed({ semiSubject: "registered" });
    const callback = await startSemi(page.request, fixture);
    const responses = await Promise.all([1, 2].map(() => page.request.get(callback.href, { maxRedirects: 0 })));
    expect(responses.map((result) => result.status()).sort()).toEqual([303, 400]);
    const before = await fixture.state<AdminState>();
    expect(before.sessions).toHaveLength(1);
    expect((await page.request.get(callback.href, { maxRedirects: 0 })).status()).toBe(400);
    expect((await fixture.state<AdminState>()).sessions).toEqual(before.sessions);
  });

  for (const fault of ["expired-code", "wrong-verifier", "redirect-mismatch"] as const) {
    write("admin:semi-" + fault, async ({ page, seed }) => {
      const fixture = await seed({ semiSubject: "registered" });
      const callback = await startSemi(page.request, fixture);
      await fixture.control({ fault: { adapter: "semi", mode: fault } });
      const response = await page.request.get(callback.href, { maxRedirects: 0 });
      expect(response.status()).toBe(400);
      expect((await fixture.state<AdminState>()).audit).toEqual([expect.objectContaining({ kind: "semi_exchange_rejected", reason: fault })]);
      await assertNoSession(page.request, fixture);
    });
  }

  write("admin:semi-unregistered-subject", async ({ page, seed }) => {
    const fixture = await seed({ semiSubject: "unregistered" });
    const callback = await startSemi(page.request, fixture);
    const denied = await page.goto(callback.href);
    expect(denied?.status()).toBe(403);
    await expect(page.getByText(names("登录被拒")[0] ?? "", { exact: true })).toBeVisible();
    await assertNoSession(page.request, fixture);
    expect((await fixture.state<AdminState>()).audit).toEqual([expect.objectContaining({ kind: "semi_unregistered_subject" })]);
  });

  write("admin:test-orders-and-tracking", async ({ page, seed }) => {
    const fixture = await seed({ orders: ["in_production", "pending_payment"], testOrderIndex: 2 });
    await login(page, fixture, "admin", "/admin/orders");
    const normal = fixture.id("order");
    const simulated = fixture.id("order2");
    await page.getByRole("checkbox", { name: names("内测订单筛选")[0], exact: true }).check();
    await expect(page.getByRole("row").filter({ hasText: simulated })).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: normal })).toHaveCount(0);
    const { items } = await json<{ items: AdminOrder[] }>(await page.request.get(orders + "?isTest=true"));
    expect(items).toEqual([expect.objectContaining({ id: simulated, isTest: true })]);
    await open(page, "/admin/orders/" + normal);
    const [carrier, tracking] = names("后台国内发货");
    await page.getByRole("textbox", { name: carrier, exact: true }).fill("Synthetic carrier");
    await page.getByRole("textbox", { name: tracking, exact: true }).fill("TEST-987");
    await page.getByRole("button", { name: names("订单操作")[0], exact: true }).click();
    await expect(page.getByRole("status")).toContainText(/shipped/i);
    expect(await fixture.state<AdminState>()).toMatchObject({
      orders: [{ id: normal, state: "shipped", carrier: "Synthetic carrier", trackingNumber: "TEST-987" }, { id: simulated, isTest: true }],
      outbox: [{ orderId: normal, kind: "order_shipped", trackingNumber: "TEST-987" }],
    });
  });

  for (const actor of actors) {
    write("admin:permissions-" + actor, async ({ page, seed }) => {
      const fixture = await seed({ matrix: true, orders: ["paid", "in_production"] });
      await fixture.signIn(page.request, actor);
      const entries = adminMatrix(fixture);
      for (const { path, method, allowed, data, success = 200 } of entries) {
        const response = await page.request.fetch(path, { method, data, maxRedirects: 0 });
        if (allowed.includes(actor)) {
          expect(response.status(), method + " " + path).toBe(success);
          if (path.endsWith("/media") || path.startsWith("/api/customize/")) {
            expect(response.headers()["content-type"]).toMatch(/^image\//);
          }
        } else {
          expect([403, 404], method + " " + path).toContain(response.status());
          if (path.includes("/media") || path.startsWith("/api/customize/")) {
            expect(response.headers()["content-type"] ?? "").not.toMatch(/^image\//);
            expect(response.headers().location).toBeUndefined();
          }
        }
      }
      const state = await fixture.state<AdminState>();
      const staff = actor === "admin" || actor === "maker-a" || actor === "maker-b";
      expect(state.orders).toMatchObject([
        { state: actor === "buyer-a" ? "cancelled" : "paid", version: actor === "buyer-a" ? 2 : 1 },
        { state: staff ? "shipped" : "in_production", version: staff ? 2 : 1 },
      ]);
      expect(state.leads).toEqual([{ id: fixture.id("lead"), deletedAt: null }]);
      expect(state.withdrawals).toEqual(staff ? [{
        status: "pending_deletion_confirmation", uploadId: fixture.id("upload"), physicallyDeleted: false,
      }] : []);
      expect(state.settings).toMatchObject({ cnShippingFlat: staff ? 2100 : 2000,
        shippingRates: { US: staff ? 1900 : 1000 } });
    });
  }
});
