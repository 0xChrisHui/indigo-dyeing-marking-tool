import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

async function ping(headers: Record<string, string>) {
  const { GET } = await import("./route");
  return GET(new Request("https://example.test/api/ping", { headers }));
}

describe("relay ping", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reports edge only for the valid relay secret", async () => {
    vi.stubEnv("EDGE_PROXY_SECRET", "a".repeat(64));
    const edge = await ping({ "x-edge-secret": "a".repeat(64) });
    expect(edge.status).toBe(200);
    expect(await edge.json()).toEqual({ ok: true, source: "edge" });
    expect(edge.headers.get("cache-control")).toContain("no-store");
  });

  it("reports direct for a missing, wrong or unconfigured secret and never echoes it", async () => {
    vi.stubEnv("EDGE_PROXY_SECRET", "a".repeat(64));
    const cases: Record<string, string>[] = [{}, { "x-edge-secret": "b".repeat(64) }, { "x-edge-secret": "a" }];
    for (const headers of cases) {
      const result = await ping(headers);
      expect(result.status).toBe(200);
      expect(await result.json()).toEqual({ ok: true, source: "direct" });
    }
    vi.stubEnv("EDGE_PROXY_SECRET", "");
    const unconfigured = await ping({ "x-edge-secret": "a".repeat(64) });
    expect(await unconfigured.json()).toEqual({ ok: true, source: "direct" });
  });
});
