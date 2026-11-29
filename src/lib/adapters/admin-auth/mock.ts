import { createHmac, timingSafeEqual } from "node:crypto";
import type { AdminAuth, AdminIdentity } from "./index";

export const mockSessionCookie = "indigo_fixture_session";

function signature(value: string, key: string) {
  return createHmac("sha256", key).update(value).digest("base64url");
}

export function mockSessionsEnabled(env = process.env): boolean {
  return env.VERCEL_ENV !== "production" && (env.TARGET_KIND === "test" || env.TARGET_KIND === "manual-test" || env.VERCEL_ENV === undefined);
}

export function issueMockSession(role: AdminIdentity["role"], key: string, now = Date.now()): string {
  if (!mockSessionsEnabled() || !key) throw new Error("Fixture sessions require a test target and configured authorization.");
  const payload = role + "." + (now + 30 * 60_000);
  return payload + "." + signature(payload, key);
}

export function verifyMockSession(token: string | undefined, key: string | undefined, now = Date.now()): AdminIdentity | null {
  if (!token || !key || !mockSessionsEnabled()) return null;
  const [role, expiry, mac, extra] = token.split(".");
  if (extra || (role !== "admin" && role !== "maker") || !expiry || !mac || !/^\d{13}$/.test(expiry) || Number(expiry) <= now) return null;
  const expected = Buffer.from(signature(role + "." + expiry, key));
  const actual = Buffer.from(mac);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return { id: "fixture-" + role, role };
}

export const mock: AdminAuth = {
  async session(token) { return verifyMockSession(token, process.env.JOBS_SHARED_SECRET); },
  async begin() { throw new Error("Use the protected fixture session route."); },
  async complete() { throw new Error("The mock uses signed fixture sessions."); },
};
