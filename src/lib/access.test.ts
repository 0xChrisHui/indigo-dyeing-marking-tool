import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { jar, session, readAdminSession } = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  session: vi.fn(),
  readAdminSession: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => jar.has(name) ? { value: jar.get(name) } : undefined }),
}));
vi.mock("./adapters/resolver", () => ({ resolveAdapter: async () => ({ implementation: { session } }) }));
vi.mock("@/features/admin", () => ({ readAdminSession }));

import { adminIdentity } from "./access";

const staff = { id: "admin-1", role: "admin" } as const;
const maker = { id: "maker-1", role: "maker" } as const;

beforeEach(() => {
  jar.clear();
  session.mockReset().mockResolvedValue(null);
  readAdminSession.mockReset().mockResolvedValue(null);
});

describe("adminIdentity", () => {
  it("is null without any cookie and does not ask the admin module", async () => {
    await expect(adminIdentity()).resolves.toBeNull();
    expect(readAdminSession).not.toHaveBeenCalled();
  });

  it("accepts a fixture session first and never consults the admin module for it", async () => {
    jar.set("indigo_fixture_session", "fixture-token");
    jar.set("indigo_session", "module-token");
    session.mockResolvedValue(staff);
    await expect(adminIdentity()).resolves.toEqual(staff);
    expect(session).toHaveBeenCalledWith("fixture-token");
    expect(readAdminSession).not.toHaveBeenCalled();
  });

  it("hands the indigo_session cookie to the admin module when there is no fixture session", async () => {
    jar.set("indigo_session", "module-token");
    readAdminSession.mockResolvedValue(maker);
    await expect(adminIdentity()).resolves.toEqual(maker);
    expect(readAdminSession).toHaveBeenCalledWith("module-token");
  });

  it("treats a rotated or revoked session as signed out", async () => {
    jar.set("indigo_session", "old-token");
    readAdminSession.mockResolvedValue(null);
    await expect(adminIdentity()).resolves.toBeNull();
  });

  it("fails closed if the admin module throws", async () => {
    jar.set("indigo_session", "module-token");
    readAdminSession.mockRejectedValue(new Error("database unavailable"));
    await expect(adminIdentity()).resolves.toBeNull();
  });
});
