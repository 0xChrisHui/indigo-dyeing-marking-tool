import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const config = import("./adapters/config");
const routing = import("./routing");

describe("stage-0 safety", () => {
  it("forces every external adapter to mock even with explicit overrides", async () => {
    const { adapterNames, adapterMode } = await config;
    const env = Object.fromEntries(adapterNames.map((name) => [`ADAPTER_${name.toUpperCase().replaceAll("-", "_")}`, "sandbox"]));
    expect(adapterNames).toHaveLength(12);
    expect(adapterNames.map((name) => adapterMode(name, { ...env, TARGET_KIND: "test" }))).toEqual(Array(12).fill("mock"));
  });

  it("rejects real rice without the gate and rejects mainnet even with the gate", async () => {
    const { assertSafety, assertTestChain } = await config;
    expect(() => assertSafety({ RICE_ASSET_KIND: "real" })).toThrow("ALLOW_REAL_RICE");
    expect(() => assertTestChain("ethereum-mainnet", { ALLOW_MAINNET: "true" })).toThrow();
  });

  it("prefers the manual region, then the verified relay and then the country", async () => {
    const { resolveRegion } = await routing;
    const headers = new Headers({ "x-edge-secret": "fixture", "x-vercel-ip-country": "US" });
    expect(resolveRegion("me", headers, "fixture")).toBe("me");
    expect(resolveRegion(undefined, headers, "fixture")).toBe("cn");
    expect(resolveRegion(undefined, headers, "other")).toBe("us");
    headers.set("x-vercel-ip-country", "HK");
    expect(resolveRegion(undefined, headers, "other")).toBe("cn");
    headers.set("user-agent", "Googlebot");
    expect(resolveRegion(undefined, headers, "fixture")).toBe("global");
  });
});

it("separates fixed application routes from regional entry routing", async () => {
  const { pathRegion, getRegionContext } = await routing;
  expect(pathRegion("/admin/orders")).toBe("global");
  expect(pathRegion("/rice/return")).toBe("global");
  expect(getRegionContext("me")).toMatchObject({ locale: "ar", dir: "rtl" });
  expect(getRegionContext("cn", "zh-Hant")).toMatchObject({ locale: "zh-Hant", dir: "ltr" });
});

it("accepts only signed, unexpired test administrator sessions", async () => {
  const { issueMockSession, verifyMockSession } = await import("./adapters/admin-auth/mock");
  const { randomUUID } = await import("node:crypto");
  const key = randomUUID();
  const now = Date.now();
  const token = issueMockSession("admin", key, now);
  expect(verifyMockSession(token, key, now)).toEqual({ id: "fixture-admin", role: "admin" });
  expect(verifyMockSession(token.replace("admin", "maker"), key, now)).toBeNull();
  expect(verifyMockSession(token, key, now + 31 * 60_000)).toBeNull();
});

it("rejects late and insufficient chain transactions", async () => {
  const { mockChainVerifier } = await import("./adapters/chain-verifier/mock");
  const quote = {
    chain: "bitcoin-testnet3", asset: "BTC", contract: null, address: "example-fixture",
    amountAtomic: 10n, confirmations: 2, validFrom: 1, expiresAt: 3,
  } as const;
  const verifier = mockChainVerifier({
    sufficient: { ...quote, blockTime: 2 },
    insufficient: { ...quote, blockTime: 2, amountAtomic: 9n },
    late: { ...quote, blockTime: 4 },
  });
  expect((await verifier.verify("sufficient", quote)).accepted).toBe(true);
  expect((await verifier.verify("insufficient", quote)).reason).toBe("insufficient_amount");
  expect((await verifier.verify("late", quote)).reason).toBe("outside_window");
});

it("stops CI without an immutable approved deployment", async () => {
  const { assertTarget } = await import("../../e2e/support/assert-target");
  expect(() => assertTarget({ CI: "true" })).toThrow("Provide BASE_URL");
  expect(() => assertTarget({ CI: "true", BASE_URL: "http://localhost:3100" })).toThrow("immutable");
});

it("rejects an automatic preview with a live-provider setting before startup", async () => {
  const { validateEnvironment } = await import("./environment");
  expect(() => validateEnvironment({ VERCEL_ENV: "preview", TARGET_KIND: "test", ADAPTER_LLM: "sandbox" })).toThrow("ADAPTER_LLM");
});

it("loads only actual mock implementations under automatic test overrides", async () => {
  vi.stubEnv("TARGET_KIND", "test");
  const { adapterNames } = await config;
  try {
    for (const name of adapterNames) vi.stubEnv("ADAPTER_" + name.toUpperCase().replaceAll("-", "_"), "sandbox");
    const { adapterDiagnostics, externalFetch, resolveAdapter } = await import("./adapters/resolver");
    const modes = await Promise.all(adapterNames.map(async (name) => (await resolveAdapter(name)).mode));
    expect(modes).toEqual(Array(12).fill("mock"));
    await expect(externalFetch("llm", new URL("http://localhost"), "http://localhost")).rejects.toThrow("manual test target");
    expect((await adapterDiagnostics()).realCalls).toBe(0);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("opts in to the rice DEMO adapter only on the manual test target", async () => {
  const { adapterMode } = await config;
  const toggle = { ADAPTER_RICE_POINTS: "sandbox" };
  expect(adapterMode("rice-points", { ...toggle, TARGET_KIND: "manual-test", RICE_ASSET_KIND: "demo" })).toBe("sandbox");
  expect(adapterMode("rice-points", { TARGET_KIND: "manual-test" })).toBe("mock");
  expect(adapterMode("rice-points", { ...toggle, TARGET_KIND: "test" })).toBe("mock");
  expect(adapterMode("rice-points", { ...toggle, TARGET_KIND: "local-dev" })).toBe("mock");
  expect(adapterMode("rice-points", { ...toggle, TARGET_KIND: "manual-test", VERCEL_ENV: "production" })).toBe("mock");
  expect(adapterMode("rice-points", { ...toggle, TARGET_KIND: "manual-test", RICE_ASSET_KIND: "real" })).toBe("mock");
});

describe("12.4 combined entry and client IP inputs", () => {
  it("applies the complete entry matrix with a trusted relay configured", async () => {
    const { resolveRegion } = await routing;
    const { routingCases, routingHeaders } = await import("../../e2e/support/region-cases");
    const value = crypto.randomUUID();
    for (const input of routingCases) {
      expect(resolveRegion("choice" in input ? input.choice : undefined, new Headers(routingHeaders(input, value)), value), input.name)
        .toBe(input.region);
    }
  });

  it("ignores the client IP from an untrusted relay", async () => {
    const { clientIp } = await routing;
    const value = crypto.randomUUID();
    const env = { NODE_ENV: "test" as const, EDGE_PROXY_SECRET: value, VERCEL_ENV: "preview" };
    const headers = new Headers({ "x-edge-client-ip": "192.0.2.1", "x-vercel-forwarded-for": "198.51.100.1" });
    expect(clientIp(headers, env)).toBe("198.51.100.1");
    headers.set("x-edge-secret", "invalid-" + value);
    expect(clientIp(headers, env)).toBe("198.51.100.1");
    headers.set("x-edge-secret", value);
    expect(clientIp(headers, env)).toBe("192.0.2.1");
    headers.set("x-edge-client-ip", "invalid");
    expect(clientIp(headers, env)).toBe("198.51.100.1");
  });
});

describe("acceptance fixture cleanup", () => {
  it("scopes every retry to the same synthetic run and validated origin", async () => {
    const { cleanupFixture } = await import("../../e2e/support/fixture-cleanup");
    const origin = "http://localhost:3100";
    const identity = {
      origin,
      runId: "e2e-" + crypto.randomUUID(),
      owner: "fixture-" + crypto.randomUUID(),
      expiresAt: new Date(0).toISOString(),
    };
    const remove = vi.fn(async () => ({ status: () => 204 }));
    for (let attempt = 0; attempt < 2; attempt++) {
      await cleanupFixture({ delete: remove }, origin, "customize", identity, true);
    }
    const call = [origin + "/api/customize/acceptance", { data: { ...identity, expiredOnly: true }, maxRedirects: 0 }];
    expect(remove.mock.calls).toEqual([call, call]);
  });

  it("rejects the wrong target, an ordinary ID, a different owner format and an invalid expiry before DELETE", async () => {
    const { cleanupFixture } = await import("../../e2e/support/fixture-cleanup");
    const origin = "http://localhost:3100";
    const identity = {
      origin,
      runId: "e2e-" + crypto.randomUUID(),
      owner: "fixture-" + crypto.randomUUID(),
      expiresAt: new Date(0).toISOString(),
    };
    const remove = vi.fn(async () => ({ status: () => 204 }));
    for (const invalid of [
      { origin: "http://localhost:3101" },
      { runId: "orders" },
      { owner: "buyer-a" },
      { expiresAt: "never" },
    ]) {
      await expect(cleanupFixture({ delete: remove }, origin, "checkout", { ...identity, ...invalid }, true))
        .rejects.toThrow("original synthetic namespace");
    }
    expect(remove).not.toHaveBeenCalled();
  });
});
