import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { cookieJar, adminIdentity, authorizeFixture, requireRun } = vi.hoisted(() => ({
  cookieJar: new Map<string, string>(),
  adminIdentity: vi.fn(),
  authorizeFixture: vi.fn(),
  requireRun: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => cookieJar.has(name) ? { value: cookieJar.get(name) } : undefined, has: (name: string) => cookieJar.has(name) }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/access", () => ({
  adminIdentity,
  matchesSecret: (candidate: string | null, expected: string | undefined) => candidate !== null && candidate === expected,
  testTarget: () => ["test", "manual-test"].includes(process.env.TARGET_KIND ?? ""),
}));
vi.mock("@/lib/acceptance/authorize", () => ({ authorizeFixture }));
vi.mock("@/lib/acceptance/runs", () => ({
  parseIdentity: (input: { runId?: string; owner?: string }) => input.runId && input.owner ? { runId: input.runId, owner: input.owner } : undefined,
  requireRun,
}));
vi.mock("@/features/content-library/scope", () => ({ sameOrigin: () => true }));

beforeEach(() => {
  cookieJar.clear();
  adminIdentity.mockReset().mockResolvedValue({ role: "admin", id: "admin-1" });
  authorizeFixture.mockReset().mockReturnValue(undefined);
  requireRun.mockReset().mockResolvedValue(undefined);
  vi.stubEnv("DATABASE_URL", "postgresql://fixture.invalid/db");
  vi.stubEnv("JOBS_SHARED_SECRET", "s".repeat(40));
});

afterEach(() => vi.unstubAllEnvs());

it("gives an admin on an automatic test target no unscoped access when no run cookie is present", async () => {
  vi.stubEnv("TARGET_KIND", "test");
  const { draftAdmin } = await import("./scope");
  expect(await draftAdmin()).toBeUndefined();
  // An acceptance token alone is not enough either: the admin must also hold a registered run session.
  cookieJar.set("acceptance_token", "token");
  expect(await draftAdmin()).toBeUndefined();
});

it("keeps unscoped admin access on manual-test", async () => {
  vi.stubEnv("TARGET_KIND", "manual-test");
  const { draftAdmin } = await import("./scope");
  expect(await draftAdmin()).toEqual({ actor: { kind: "admin", id: "admin-1" } });
});

it("rejects a non-admin session on every test target", async () => {
  adminIdentity.mockResolvedValue({ role: "maker", id: "maker-1" });
  for (const target of ["test", "manual-test"]) {
    vi.stubEnv("TARGET_KIND", target);
    const { draftAdmin } = await import("./scope");
    expect(await draftAdmin()).toBeUndefined();
  }
});

it("still returns the scoped actor for a valid, registered run session", async () => {
  vi.stubEnv("TARGET_KIND", "test");
  const { draftAdmin, issueDraftSession } = await import("./scope");
  const run = { runId: "e2e-11111111-1111-1111-1111-111111111111", owner: "fixture-22222222-2222-2222-2222-222222222222" };
  cookieJar.set("indigo_ig_drafts", issueDraftSession(run, "s".repeat(40)));
  authorizeFixture.mockReturnValue({ modules: "*" });
  requireRun.mockResolvedValue(run);
  expect(await draftAdmin()).toEqual({ actor: { kind: "admin", id: "admin-1" }, run });
  // The same cookie without fixture authorization is refused.
  authorizeFixture.mockReturnValue(undefined);
  expect(await draftAdmin()).toBeUndefined();
});
