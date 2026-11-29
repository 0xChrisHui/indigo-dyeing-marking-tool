import { afterEach, expect, it, vi } from "vitest";
import { resolveAdapter } from "./resolver";
import type { RicePoints } from "./types";

vi.mock("server-only", () => ({}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock("@/features/rice-points/adapters/sandbox");
});

it("falls back to mock when the rice DEMO registration is empty", async () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("TARGET_KIND", "manual-test");
  vi.stubEnv("ADAPTER_RICE_POINTS", "sandbox");
  vi.stubEnv("RICE_ASSET_KIND", "demo");
  expect((await resolveAdapter("rice-points")).mode).toBe("mock");
});

it("loads the registered rice DEMO implementation only after manual opt-in", async () => {
  const demo: RicePoints = {
    async createIntent(input) { return { id: input.orderId, status: "pending" }; },
    async lookupIntent() { return null; },
  };
  const load = vi.fn(() => ({ sandboxAdapters: { "rice-points": demo } }));
  vi.doMock("@/features/rice-points/adapters/sandbox", load);
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("ADAPTER_RICE_POINTS", "sandbox");
  vi.stubEnv("RICE_ASSET_KIND", "demo");
  vi.stubEnv("TARGET_KIND", "test");
  expect((await resolveAdapter("rice-points")).mode).toBe("mock");
  expect(load).not.toHaveBeenCalled();

  vi.stubEnv("TARGET_KIND", "manual-test");
  vi.stubEnv("RICE_ASSET_KIND", "real");
  vi.stubEnv("ALLOW_REAL_RICE", "true");
  await expect(resolveAdapter("rice-points")).rejects.toThrow("ALLOW_REAL_RICE");
  expect(load).not.toHaveBeenCalled();

  vi.stubEnv("RICE_ASSET_KIND", "demo");
  expect(await resolveAdapter("rice-points")).toEqual({ mode: "sandbox", implementation: demo });
  expect(load).toHaveBeenCalledOnce();
});
