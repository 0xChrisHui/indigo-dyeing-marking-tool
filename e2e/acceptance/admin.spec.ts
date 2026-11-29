import { expect, test } from "@playwright/test";
import { delivered } from "../support/delivered";

if (delivered("admin")) {
  test("admin:guest-denied", async ({ request }) => {
    for (const path of ["/admin/orders", "/api/admin/orders", "/api/admin/settings"]) {
      const result = await request.get(path, { maxRedirects: 0 });
      expect(path.startsWith("/api/") ? [401, 403] : [401, 403, 404]).toContain(result.status());
    }
  });
}
