import { expect, test } from "@playwright/test";
import { delivered } from "../support/delivered";

if (delivered("content-library")) {
  test("content-library:approval", async ({ request }) => {
    const result = await request.get("/api/library/samples?region=eu");
    expect(result.status()).toBe(200);
    const samples: { status: string; imageRoute: string }[] = await result.json();
    expect(samples.length).toBeGreaterThan(0);
    for (const sample of samples) {
      expect(sample.status).toBe("approved");
      expect(sample.imageRoute).toMatch(/^\/(?!\/)/);
      expect((await request.get(sample.imageRoute)).ok()).toBe(true);
    }
  });
}
