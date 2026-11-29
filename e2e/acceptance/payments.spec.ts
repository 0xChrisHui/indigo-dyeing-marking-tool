import { expect, test } from "@playwright/test";
import { delivered } from "../support/delivered";
import { assertMockApplication } from "../support/assert-target";

if (delivered("payments")) {
  test("payments:callback", async ({ request, page, baseURL }) => {
    await page.goto("/global/pay");
    await expect(page.getByText("Payment method", { exact: true })).toBeVisible();
    expect(baseURL).toBeTruthy();
    await assertMockApplication(baseURL ?? "", process.env);
    const result = await request.post("/api/webhooks/stripe", {
      headers: { "Stripe-Signature": "invalid-fixture" },
      data: { id: "fixture-invalid-signature", type: "checkout.session.completed" },
    });
    expect([400, 401, 403]).toContain(result.status());
  });
}
