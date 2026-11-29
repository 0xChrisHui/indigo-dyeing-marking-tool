import { expect, test } from "@playwright/test";
import { delivered } from "../support/delivered";

if (delivered("ig-drafts")) {
  test("ig-drafts:draft-pack", async ({ request }) => {
    const result = await request.get("/api/admin/instagram/drafts/fixture-pending/download");
    expect([401, 403]).toContain(result.status());
    expect(result.headers()["content-type"] ?? "").not.toContain("application/zip");
  });
}
