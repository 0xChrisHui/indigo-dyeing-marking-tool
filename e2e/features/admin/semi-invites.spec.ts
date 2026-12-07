import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { acceptance, later, moduleTest, open } from "../../support/acceptance";

const test = moduleTest("admin");
const endpoint = "/api/admin/settings/semi-invites";

acceptance("admin", () => {
  test("only administrators can issue or revoke independent Semi invitations", async ({ page, seed }) => {
    const fixture = await seed({ semiSubject: "unregistered" });
    await fixture.signIn(page.request, "maker-a");
    await open(page, "/admin");
    await expect(page.getByRole("heading", { name: "Semi invitations" })).toHaveCount(0);
    for (const role of ["admin", "maker"]) {
      expect((await page.request.post(endpoint, { data: { action: "create", role } })).status()).toBe(403);
    }

    await fixture.signIn(page.request, "admin");
    const errors: string[] = [];
    page.on("pageerror", () => errors.push("page exception"));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push("console error");
    });
    await open(page, "/admin");
    const panel = page.getByRole("region", { name: "Semi invitations" });
    const latest = panel.getByRole("textbox", { name: "Invitation link" });

    await panel.getByRole("combobox", { name: "Role" }).selectOption("admin");
    await panel.getByRole("button", { name: "Generate invitation" }).click();
    await expect(latest).toHaveValue(/\/auth\/semi\/invite#token=/);
    const adminLink = await latest.inputValue();

    await panel.getByRole("combobox", { name: "Role" }).selectOption("maker");
    const created = page.waitForResponse((response) => response.url().endsWith(endpoint) && response.status() === 201);
    await panel.getByRole("button", { name: "Generate invitation" }).click();
    await created;
    await expect(latest).not.toHaveValue(adminLink);
    const makerLink = await latest.inputValue();
    const adminRow = panel.getByRole("row", { name: /Administrator.*Active/ });
    const makerRow = panel.getByRole("row", { name: /Maker.*Active/ });
    await expect(makerRow).toBeVisible();
    await adminRow.getByRole("button", { name: /Revoke invitation/ }).click();
    await expect(panel.getByRole("row", { name: /Administrator.*Revoked/ })).toBeVisible();
    await expect(makerRow).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
    expect(errors).toEqual([]);

    await fixture.signIn(page.request, "guest");
    const start = async (link: string) => {
      const url = new URL(link);
      const token = new URLSearchParams(url.hash.slice(1)).get("token") ?? "";
      return page.request.post(url.origin + url.pathname + "/accept", {
        form: { token }, headers: { origin: url.origin }, maxRedirects: 0,
      });
    };
    expect((await start(adminLink)).status()).toBe(403);
    await open(page, makerLink);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Sign in with Semi" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: "Administration", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Semi invitations" })).toHaveCount(0);
    expect((await start(makerLink)).status()).toBe(403);
    expect(errors).toEqual([]);
  });

  test("Semi rejects an invitation that expires during sign-in and grants the role from a fresh link", async ({ page, seed }) => {
    const fixture = await seed({ semiSubject: "unregistered" });
    await fixture.signIn(page.request, "admin");
    const response = await page.request.post(endpoint, { data: { action: "create", role: "admin" } });
    expect(response.status()).toBe(201);
    const { link, invitation } = await response.json() as { link: string; invitation: { expiresAt: string } };
    expect(invitation.expiresAt).toBe(later(48 * 60));

    await fixture.signIn(page.request, "guest");
    await fixture.control({ clock: later(48 * 60 - 1) });
    const url = new URL(link);
    const start = await page.request.post(url.origin + url.pathname + "/accept", {
      form: { token: new URLSearchParams(url.hash.slice(1)).get("token") ?? "" },
      headers: { origin: url.origin }, maxRedirects: 0,
    });
    expect(start.status()).toBe(303);
    const authorize = await page.request.get(start.headers().location ?? "", { maxRedirects: 0 });
    expect(authorize.status()).toBe(302);
    await fixture.control({ clock: later(48 * 60) });
    const callback = await page.request.get(authorize.headers().location ?? "", { maxRedirects: 0 });
    expect(callback.status()).toBe(403);
    expect((await page.request.get("/admin", { maxRedirects: 0 })).status()).toBe(404);

    await fixture.signIn(page.request, "admin");
    const fresh = await page.request.post(endpoint, { data: { action: "create", role: "admin" } });
    expect(fresh.status()).toBe(201);
    const { link: freshLink } = await fresh.json() as { link: string };
    await fixture.signIn(page.request, "guest");
    await open(page, freshLink);
    await page.getByRole("button", { name: "Sign in with Semi" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: "Semi invitations" })).toBeVisible();
  });
});
