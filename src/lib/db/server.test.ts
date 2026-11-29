import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { query, release } = vi.hoisted(() => ({
  query: vi.fn<(statement: string, values?: unknown[]) => Promise<{ rows: unknown[] }>>(),
  release: vi.fn(),
}));
vi.mock("pg", () => ({
  Pool: class { async connect() { return { query, release }; } },
}));

const revision = "c".repeat(40);
const slot = "pr_slot_07";

function database(registry: unknown[] = [], identity: { role: string; schema: string } = { role: "test_web", schema: "business_test" }) {
  query.mockImplementation(async (statement) => {
    if (statement.startsWith("select schema_name from pr_schemas")) return { rows: registry };
    if (statement.startsWith("select pg_advisory_xact_lock_shared")) return { rows: [] };
    if (statement.startsWith("select current_user")) return { rows: [identity] };
    return { rows: [] };
  });
}

const statements = () => query.mock.calls.map(([statement]) => statement);

beforeEach(async () => {
  query.mockReset();
  release.mockReset();
  vi.resetModules();
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("TARGET_KIND", "test");
  vi.stubEnv("DATABASE_URL", "postgresql://test_web:x@ep-example-pooler.us-east-2.aws.neon.tech/isolated?sslmode=require");
  vi.stubEnv("EXPECTED_NEON_POOLED_HOST", "ep-example-pooler.us-east-2.aws.neon.tech");
  vi.stubEnv("EXPECTED_NEON_DATABASE", "isolated");
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", revision);
});

afterEach(() => vi.unstubAllEnvs());

describe("withDatabase schema selection", () => {
  it("uses the reference schema unless the disposable mode is switched on", async () => {
    database();
    const { withDatabase } = await import("./server");
    await withDatabase({ kind: "guest" }, async () => "done");
    expect(statements()).toContain("set local search_path to business_test, pg_catalog");
    expect(statements().some((statement) => statement.includes("pr_schemas"))).toBe(false);
  });

  it("resolves the slot registered for this exact revision and acts as the caller inside it", async () => {
    vi.stubEnv("ACCEPTANCE_SCHEMA_MODE", "disposable");
    database([{ schema_name: slot }], { role: "test_web", schema: slot });
    const { withDatabase } = await import("./server");
    await withDatabase({ kind: "maker", id: "maker-a" }, async () => "done");
    const lookup = query.mock.calls.find(([statement]) => statement.startsWith("select schema_name from pr_schemas"));
    expect(lookup?.[1]).toEqual([revision]);
    // The slot is locked in shared mode, then looked up again, before the search path is switched.
    const lockAt = statements().findIndex((statement) => statement.startsWith("select pg_advisory_xact_lock_shared"));
    const lookups = statements().flatMap((statement, index) => statement.startsWith("select schema_name from pr_schemas") ? [index] : []);
    expect(query.mock.calls[lockAt]?.[1]).toEqual(["acceptance-slot:" + slot]);
    expect(lookups).toHaveLength(2);
    expect(lookups[0]).toBeLessThan(lockAt);
    expect(lookups[1]).toBeGreaterThan(lockAt);
    expect(statements().indexOf("set local search_path to " + slot + ", pg_catalog")).toBeGreaterThan(lookups[1] ?? 0);
    const order = statements();
    expect(order.indexOf("set local search_path to " + slot + ", pg_catalog")).toBeGreaterThan(order.indexOf(lookup?.[0] ?? ""));
    // The lookup runs as system; the caller's identity is applied afterwards.
    const actors = query.mock.calls.filter(([statement]) => statement.includes("set_config('indigo.actor_kind'"));
    expect(actors[0]?.[0]).toContain("'system'");
    expect(actors[1]?.[1]).toEqual(["maker", "maker-a"]);
  });

  it("refuses to run when the slot was reassigned while waiting for its lock", async () => {
    vi.stubEnv("ACCEPTANCE_SCHEMA_MODE", "disposable");
    let lookups = 0;
    query.mockImplementation(async (statement) => {
      if (statement.startsWith("select schema_name from pr_schemas")) return { rows: lookups++ === 0 ? [{ schema_name: slot }] : [] };
      return { rows: [] };
    });
    const { withDatabase } = await import("./server");
    await expect(withDatabase({ kind: "guest" }, async () => "done")).rejects.toThrow(/changed; retry/);
    expect(statements()).toContain("rollback");
  });

  it("fails closed when no ready slot exists for the revision", async () => {
    vi.stubEnv("ACCEPTANCE_SCHEMA_MODE", "disposable");
    database([]);
    const { withDatabase } = await import("./server");
    await expect(withDatabase({ kind: "guest" }, async () => "done")).rejects.toThrow(/No ready disposable test schema/);
    expect(statements()).toContain("rollback");
    expect(statements()).not.toContain("commit");
  });

  it("rejects a registry answer that is not a slot name", async () => {
    vi.stubEnv("ACCEPTANCE_SCHEMA_MODE", "disposable");
    database([{ schema_name: "business_prod" }]);
    const { withDatabase } = await import("./server");
    await expect(withDatabase({ kind: "guest" }, async () => "done")).rejects.toThrow(/No ready disposable test schema/);
  });

  it("requires the deployment revision", async () => {
    vi.stubEnv("ACCEPTANCE_SCHEMA_MODE", "disposable");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "");
    database([{ schema_name: slot }]);
    const { withDatabase } = await import("./server");
    await expect(withDatabase({ kind: "guest" }, async () => "done")).rejects.toThrow(/revision/);
  });

  it("checks that the effective schema is the resolved one", async () => {
    vi.stubEnv("ACCEPTANCE_SCHEMA_MODE", "disposable");
    database([{ schema_name: slot }], { role: "test_web", schema: "business_test" });
    const { withDatabase } = await import("./server");
    await expect(withDatabase({ kind: "guest" }, async () => "done")).rejects.toThrow(/effective test application role and schema/);
  });

  it("never switches mode for manual-test or when the flag is absent", async () => {
    const { usesDisposableSchema } = await import("./server");
    expect(usesDisposableSchema({ ACCEPTANCE_SCHEMA_MODE: "disposable", TARGET_KIND: "manual-test", VERCEL_ENV: "preview" })).toBe(false);
    expect(usesDisposableSchema({ ACCEPTANCE_SCHEMA_MODE: "disposable", TARGET_KIND: "test", VERCEL_ENV: "production" })).toBe(false);
    expect(usesDisposableSchema({ ACCEPTANCE_SCHEMA_MODE: "disposable", TARGET_KIND: "test" })).toBe(false);
    expect(usesDisposableSchema({ TARGET_KIND: "test", VERCEL_ENV: "preview" })).toBe(false);
    expect(usesDisposableSchema({ ACCEPTANCE_SCHEMA_MODE: "disposable", TARGET_KIND: "test", VERCEL_ENV: "preview" })).toBe(true);
  });
});
