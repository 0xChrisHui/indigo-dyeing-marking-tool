import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { acceptance, moduleTest, open } from "../../support/acceptance";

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
});
