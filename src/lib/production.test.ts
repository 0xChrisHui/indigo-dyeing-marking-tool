import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Cold imports of the route graph are slow when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30_000 });

const { query, release } = vi.hoisted(() => ({
  query: vi.fn<(statement: string, values?: unknown[]) => Promise<{ rows: unknown[]; rowCount?: number }>>(),
  release: vi.fn(),
}));
vi.mock("pg", () => ({ Pool: class { async connect() { return { query, release }; } } }));

const host = "ep-prod-example-pooler.us-east-2.aws.neon.tech";
const production = {
  TARGET_KIND: "production", VERCEL_ENV: "production", VERCEL_GIT_COMMIT_SHA: "a".repeat(40),
  DATABASE_URL: `postgresql://prod_web:x@${host}/proddb?sslmode=require`,
  EXPECTED_NEON_POOLED_HOST: host, EXPECTED_NEON_DATABASE: "proddb",
  CRON_SECRET: "c".repeat(32), ADMIN_AUTH_PROVIDER: "semi",
  SEMI_ISSUER: "https://semi.example", SEMI_CLIENT_ID: "client", SEMI_CLIENT_SECRET: "secret",
  SEMI_REDIRECT_URI: "https://shop.example/auth/semi/callback",
  TELEGRAM_BOT_TOKEN: "123456:" + "a".repeat(30), TELEGRAM_CHAT_ID: "12345", TELEGRAM_API_ORIGIN: "https://api.telegram.org/",
} as const;

beforeEach(() => { vi.resetModules(); query.mockReset(); release.mockReset(); });
afterEach(() => vi.unstubAllEnvs());

describe("production environment matrix", () => {
  it("accepts the complete production configuration", async () => {
    const { validateEnvironment } = await import("./environment");
    expect(validateEnvironment(production).mode).toBe("production");
    expect(validateEnvironment({ ...production, SEMI_FRONTEND_URL: "https://semi.example" }).mode).toBe("production");
  });

  it.each(["DATABASE_URL", "EXPECTED_NEON_POOLED_HOST", "EXPECTED_NEON_DATABASE", "CRON_SECRET", "ADMIN_AUTH_PROVIDER",
    "SEMI_ISSUER", "SEMI_CLIENT_ID", "SEMI_CLIENT_SECRET", "SEMI_REDIRECT_URI", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID",
    "TELEGRAM_API_ORIGIN", "TARGET_KIND"] as const)("stops without %s", async (name) => {
    const { validateEnvironment } = await import("./environment");
    expect(() => validateEnvironment({ ...production, [name]: undefined })).toThrow();
  });

  it.each(["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "RESEND_API_KEY", "RICE_PAYMENT_KEY", "CRYPTO_RPC_URL", "ALLOW_MAINNET",
    "ALLOW_REAL_RICE", "JOBS_SHARED_SECRET", "SAMPLE_WEBHOOK_SECRET", "EDGE_PROXY_SECRET", "ACCEPTANCE_VERIFY_KEY",
    "ACCEPTANCE_SCHEMA_MODE", "BLOB_UPLOADS_READ_WRITE_TOKEN", "ADAPTER_PAYMENTS_INTL", "ADAPTER_NOTIFY", "INSTAGRAM_ACCESS_TOKEN",
  ] as const)("refuses %s in production", async (name) => {
    const { validateEnvironment } = await import("./environment");
    expect(() => validateEnvironment({ ...production, [name]: "x" })).toThrow(name);
  });

  it("refuses a miswired target kind in every environment", async () => {
    const { validateEnvironment } = await import("./environment");
    for (const kind of ["test", "manual-test", "mock-worker", undefined]) {
      expect(() => validateEnvironment({ ...production, TARGET_KIND: kind })).toThrow();
    }
    expect(() => validateEnvironment({ ...production, VERCEL_ENV: "preview" })).toThrow();
    expect(() => validateEnvironment({ TARGET_KIND: "production" })).toThrow("production deployment only");
    expect(() => validateEnvironment({ TARGET_KIND: "production", VERCEL_ENV: "preview", JOBS_SHARED_SECRET: "x", DATABASE_URL: "x" })).toThrow();
  });

  it("holds production to Semi sign-in, a strong cron secret and the real Telegram origin", async () => {
    const { validateEnvironment } = await import("./environment");
    expect(() => validateEnvironment({ ...production, ADMIN_AUTH_PROVIDER: "neon" })).toThrow("semi");
    expect(() => validateEnvironment({ ...production, CRON_SECRET: "short" })).toThrow("CRON_SECRET");
    expect(() => validateEnvironment({ ...production, TELEGRAM_API_ORIGIN: "https://relay.example/" })).toThrow("Telegram");
    expect(() => validateEnvironment({ ...production, TELEGRAM_BOT_TOKEN: "bad" })).toThrow("alert bot");
  });

  it("wires production only to its own pinned Neon project and prod_web role", async () => {
    const { validateEnvironment, assertNeonTarget } = await import("./environment");
    const wrong = (url: string) => () => validateEnvironment({ ...production, DATABASE_URL: url });
    expect(wrong(`postgresql://test_web:x@${host}/proddb?sslmode=require`)).toThrow("isolated Neon");
    expect(wrong(`postgresql://prod_migrator:x@${host}/proddb?sslmode=require`)).toThrow("isolated Neon");
    expect(wrong(`postgresql://prod_web:x@ep-test-example-pooler.us-east-2.aws.neon.tech/proddb?sslmode=require`)).toThrow("isolated Neon");
    expect(wrong(`postgresql://prod_web:x@${host}/testdb?sslmode=require`)).toThrow("isolated Neon");
    expect(wrong(`postgresql://prod_web:x@${host}/proddb`)).toThrow("isolated Neon");
    expect(wrong(`postgresql://prod_web:x@${host.replace("-pooler", "")}/proddb?sslmode=require`)).toThrow("isolated Neon");
    expect(assertNeonTarget(production).username).toBe("prod_web");
  });

  it("keeps preview and manual test on the test role and never on the production role", async () => {
    const { assertNeonTarget } = await import("./environment");
    const preview = { VERCEL_ENV: "preview", TARGET_KIND: "test", EXPECTED_NEON_POOLED_HOST: host, EXPECTED_NEON_DATABASE: "proddb" };
    expect(() => assertNeonTarget({ ...preview, DATABASE_URL: production.DATABASE_URL })).toThrow("isolated Neon");
    expect(() => assertNeonTarget({ ...preview, TARGET_KIND: "manual-test", DATABASE_URL: production.DATABASE_URL })).toThrow("isolated Neon");
    expect(() => assertNeonTarget({ ...preview, TARGET_KIND: "production", DATABASE_URL: production.DATABASE_URL.replace("prod_web", "test_web") })).toThrow("isolated Neon");
    expect(assertNeonTarget({ ...preview, DATABASE_URL: production.DATABASE_URL.replace("prod_web", "test_web") }).username).toBe("test_web");
  });
});

describe("production database identity", () => {
  function stub(identity: { role: string; schema: string }, probe: { database: string; scope: string | null } = { database: "proddb", scope: "production" }) {
    for (const [name, value] of Object.entries(production)) vi.stubEnv(name, value);
    query.mockImplementation(async (statement) => {
      if (statement.startsWith("select current_user")) return { rows: [identity] };
      if (statement.includes("current_database()")) return { rows: [probe] };
      return { rows: [] };
    });
  }
  const right = { role: "prod_web", schema: "business_prod" };

  it("works in business_prod as prod_web and never touches the disposable slot registry", async () => {
    stub({ role: "prod_web", schema: "business_prod" });
    const { withDatabase } = await import("./db/server");
    await withDatabase({ kind: "guest" }, async () => "ok");
    const statements = query.mock.calls.map(([statement]) => statement);
    expect(statements).toContain("set local search_path to business_prod, pg_catalog");
    expect(statements.some((statement) => statement.includes("pr_schemas"))).toBe(false);
    expect(statements.some((statement) => statement.includes("business_test"))).toBe(false);
  });

  it("fails when the connection resolves to the test role or schema", async () => {
    for (const identity of [{ role: "test_web", schema: "business_prod" }, { role: "prod_web", schema: "business_test" }]) {
      stub(identity);
      vi.resetModules();
      const { withDatabase } = await import("./db/server");
      await expect(withDatabase({ kind: "guest" }, async () => "ok")).rejects.toThrow("effective production application role");
    }
  });

  it("reports isolation only for the pinned database whose settings say production", async () => {
    const cases: [string, { database: string; scope: string | null }, boolean][] = [
      ["matching", { database: "proddb", scope: "production" }, true],
      ["missing scope row", { database: "proddb", scope: null }, false],
      ["wrong scope", { database: "proddb", scope: "test" }, false],
      ["wrong database", { database: "testdb", scope: "production" }, false],
    ];
    for (const [label, probe, expected] of cases) {
      stub(right, probe);
      vi.resetModules();
      const { productionIsolation } = await import("./db/isolation");
      expect(await productionIsolation(1_000), label).toBe(expected);
    }
  });

  it("reads the scope as the system actor and never returns the value", async () => {
    stub(right);
    const { productionIsolation, resetIsolationCache } = await import("./db/isolation");
    resetIsolationCache();
    await productionIsolation(1_000);
    const calls = query.mock.calls.map(([statement, values]) => ({ statement, values }));
    expect(calls.some((call) => call.statement.includes("set_config") && JSON.stringify(call.values) === '["system",""]')).toBe(true);
    expect(calls.some((call) => call.statement.includes("deployment_scope"))).toBe(true);
    expect(calls.filter((call) => call.statement.includes("settings")).every((call) => call.statement.includes("setting_key = 'deployment_scope'"))).toBe(true);
  });

  it("keeps a good answer for five minutes and a failed one for one minute", async () => {
    stub(right);
    const { productionIsolation, resetIsolationCache } = await import("./db/isolation");
    resetIsolationCache();
    const probes = () => query.mock.calls.filter(([statement]) => statement.includes("current_database()")).length;
    expect(await productionIsolation(0)).toBe(true);
    expect(await productionIsolation(299_000)).toBe(true);
    expect(probes()).toBe(1);
    expect(await productionIsolation(300_001)).toBe(true);
    expect(probes()).toBe(2);
    stub(right, { database: "testdb", scope: "production" });
    expect(await productionIsolation(700_000)).toBe(false);
    expect(probes()).toBe(3);
    expect(await productionIsolation(759_000)).toBe(false);
    expect(probes()).toBe(3);
    expect(await productionIsolation(760_001)).toBe(false);
    expect(probes()).toBe(4);
  });

  it("reports 503 and no names from the health check when production is wired to the wrong identity", async () => {
    vi.doMock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
    stub({ role: "test_web", schema: "business_test" });
    const { GET } = await import("@/app/api/health/route");
    const response = await GET();
    const body = await response.json();
    expect(response.status).toBe(503);
    expect(body.isolation).toBe(false);
    expect(JSON.stringify(body)).not.toMatch(/proddb|prod_web|business_|neon/i);
  });

  it("answers production health with exactly four fields and the contract values", async () => {
    vi.doMock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
    stub(right);
    const { GET } = await import("@/app/api/health/route");
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ target: "production", revision: "a".repeat(40), schemaMode: "shared", isolation: true });
  });

  it("keeps the adapter diagnostics on non-production health", async () => {
    vi.doMock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("TARGET_KIND", "test");
    const { GET } = await import("@/app/api/health/route");
    const body = await (await GET()).json();
    expect(Object.keys(body).sort()).toEqual(["modes", "realCalls", "revision", "schemaMode", "target"]);
  });
});

describe("production adapters and scheduled access", () => {
  it("opens exactly the Semi sign-in and the alert channel, and only on the production target", async () => {
    const { adapterMode, adapterNames } = await import("./adapters/config");
    const modes = Object.fromEntries(adapterNames.map((name) => [name, adapterMode(name, production)]));
    expect(Object.entries(modes).filter(([, mode]) => mode === "sandbox").map(([name]) => name).sort()).toEqual(["admin-auth", "notify"]);
    for (const name of adapterNames) {
      expect(adapterMode(name, { ...production, TARGET_KIND: "manual-test" })).toBe("mock");
      expect(adapterMode(name, { ...production, VERCEL_ENV: "preview", ADAPTER_NOTIFY: "sandbox" })).toBe("mock");
    }
  });

  it("allows real calls from production only through the two opened adapters", async () => {
    for (const [name, value] of Object.entries(production)) vi.stubEnv(name, value);
    const { trackExternalCall } = await import("./adapters/resolver");
    await expect(trackExternalCall(async () => "ok", "notify")).resolves.toBe("ok");
    await expect(trackExternalCall(async () => "ok", "payments-intl")).rejects.toThrow("manual test target");
    await expect(trackExternalCall(async () => "ok")).rejects.toThrow("manual test target");
  });

  it("authorizes the cron bearer only on the production target", async () => {
    const { authorizeCron } = await import("./access");
    const request = (secret: string) => new Request("https://example.test", { headers: { authorization: "Bearer " + secret } });
    for (const [name, value] of Object.entries(production)) vi.stubEnv(name, value);
    expect(authorizeCron(request(production.CRON_SECRET))).toBe(true);
    expect(authorizeCron(request("x".repeat(32)))).toBe(false);
    expect(authorizeCron(new Request("https://example.test", { headers: { authorization: "Bearer " + production.CRON_SECRET + "x".repeat(600) } }))).toBe(false);
    expect(authorizeCron(new Request("https://example.test"))).toBe(false);
    vi.stubEnv("TARGET_KIND", "test");
    expect(authorizeCron(request(production.CRON_SECRET))).toBe(false);
  });

  it("compares secrets by digest and keeps the jobs behaviour", async () => {
    const { matchesSecret, authorizeJobs } = await import("./access");
    expect(matchesSecret("abc", "abc")).toBe(true);
    expect(matchesSecret("abc", "abd")).toBe(false);
    expect(matchesSecret("abc", "abcd")).toBe(false);
    expect(matchesSecret("", "abc")).toBe(false);
    expect(matchesSecret(null, "abc")).toBe(false);
    expect(matchesSecret("abc", undefined)).toBe(false);
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("TARGET_KIND", "test");
    vi.stubEnv("JOBS_SHARED_SECRET", "jobs-secret-value");
    const call = (value?: string) => authorizeJobs(new Request("https://example.test", value ? { headers: { authorization: value } } : undefined));
    expect(call("Bearer jobs-secret-value")).toBe(true);
    expect(call("Bearer jobs-secret-valuf")).toBe(false);
    expect(call("jobs-secret-value")).toBe(false);
    expect(call()).toBe(false);
    vi.stubEnv("VERCEL_ENV", "production");
    expect(call("Bearer jobs-secret-value")).toBe(false);
  });
});
