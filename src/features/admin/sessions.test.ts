import { beforeEach, expect, test, vi } from "vitest";
import { browserCookie, hash, readAdminSession } from "./sessions";

const mocks = vi.hoisted(() => ({ get: vi.fn(), query: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: mocks.get }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/db/server", () => ({
  withDatabase: (_actor: unknown, operation: (db: { query: typeof mocks.query }) => unknown) => operation({ query: mocks.query }),
}));

const browser = "b".repeat(43);
const token = "a".repeat(43);
const actor = "10000000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.query.mockResolvedValueOnce({ rows: [{
    actor_id: actor, access_kind: "maker", provider: "fixture-provider", subject: "fixture-subject",
    run_id: null, browser_hash: hash(browser),
  }] });
  mocks.query.mockResolvedValue({ rows: [{ access_kind: "maker" }] });
});

test("a copied real session cookie cannot authenticate without the bound browser cookie", async () => {
  expect(await readAdminSession(token)).toBeNull();
  expect(mocks.query).toHaveBeenCalledTimes(1);
});

test("a real session uses the bound browser and still checks the enrolled role", async () => {
  mocks.get.mockImplementation((name: string) => name === browserCookie ? { value: browser } : undefined);
  expect(await readAdminSession(token)).toEqual({ id: actor, role: "maker" });
  expect(mocks.query).toHaveBeenCalledTimes(2);
});
