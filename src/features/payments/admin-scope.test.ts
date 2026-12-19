import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { adminIdentity, adminFixture } = vi.hoisted(() => ({ adminIdentity: vi.fn(), adminFixture: vi.fn() }));
vi.mock("@/lib/access", () => ({ adminIdentity }));
vi.mock("@/lib/adapters/resolver", () => ({ resolveAdapter: vi.fn() }));
vi.mock("@/lib/crypto/addresses", () => ({ testAssets: {} }));
vi.mock("@/features/customize/http", () => ({ missing: vi.fn(), privateJson: vi.fn() }));
vi.mock("./acceptance", () => ({ adminFixture }));
vi.mock("./address", () => ({ normalizeAddress: vi.fn() }));
vi.mock("./adapters/chain", () => ({ readTransfer: vi.fn() }));
vi.mock("./crypto", () => ({ problem: vi.fn(), transactionHash: vi.fn() }));
vi.mock("./store", () => ({ fixture: vi.fn(), system: { kind: "system" }, withDatabase: vi.fn() }));

import { paymentsAdmin } from "./refunds";

const run = { runId: "e2e-11111111-1111-4111-8111-111111111111", owner: "fixture-22222222-2222-4222-8222-222222222222" };

beforeEach(() => {
  adminIdentity.mockReset().mockResolvedValue({ id: "admin-1", role: "admin" });
  adminFixture.mockReset().mockResolvedValue(undefined);
  vi.unstubAllEnvs();
});

describe("paymentsAdmin", () => {
  it("scopes an admin on an automatic test target to the registered payments run", async () => {
    vi.stubEnv("TARGET_KIND", "test");
    adminFixture.mockResolvedValue(run);
    await expect(paymentsAdmin()).resolves.toEqual({ actor: "admin-1", run: run.runId });
  });

  it("refuses an admin on an automatic test target whose run cookie is missing or expired", async () => {
    vi.stubEnv("TARGET_KIND", "test");
    await expect(paymentsAdmin()).resolves.toBeNull();
  });

  it("keeps unscoped access for manual-test", async () => {
    vi.stubEnv("TARGET_KIND", "manual-test");
    await expect(paymentsAdmin()).resolves.toEqual({ actor: "admin-1", run: null });
  });

  it("scopes maker access and refuses anonymous or expired fixture sessions", async () => {
    vi.stubEnv("TARGET_KIND", "test");
    adminIdentity.mockResolvedValue({ id: "maker-1", role: "maker" });
    await expect(paymentsAdmin()).resolves.toBeNull();
    adminFixture.mockResolvedValue(run);
    await expect(paymentsAdmin()).resolves.toEqual({ actor: "maker-1", run: run.runId });
    adminIdentity.mockResolvedValue(null);
    await expect(paymentsAdmin()).resolves.toBeNull();
  });
});
