import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { AdminIdentity } from "./adapters/admin-auth";
import { mockSessionCookie } from "./adapters/admin-auth/mock";
import { resolveAdapter } from "./adapters/resolver";
import { isProduction } from "./environment";

export function matchesSecret(candidate: string | null, expected: string | undefined): boolean {
  if (!candidate || !expected) return false;
  // Compare fixed-length digests so the comparison time does not reveal the length of the expected value.
  const left = createHash("sha256").update(candidate).digest();
  const right = createHash("sha256").update(expected).digest();
  return timingSafeEqual(left, right);
}

export function testTarget(): boolean {
  return process.env.VERCEL_ENV !== "production" && ["test", "manual-test"].includes(process.env.TARGET_KIND ?? "");
}

// Vercel Cron calls the production-only scheduled entry with the project's CRON_SECRET as a bearer token.
export function authorizeCron(request: Request): boolean {
  if (!isProduction(process.env)) return false;
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");
  if (!secret || secret.length < 16 || !header || header.length > 512) return false;
  return matchesSecret(header, "Bearer " + secret);
}

export function authorizeJobs(request: Request): boolean {
  if (!testTarget()) return false;
  const secret = process.env.JOBS_SHARED_SECRET;
  return Boolean(secret) && matchesSecret(request.headers.get("authorization"), "Bearer " + secret);
}

// The cookie that holds a local session the admin module issued after a Semi login (real or the test fixture's fake).
export const adminSessionCookie = "indigo_session";

// The single backend sign-in check. A signed fixture session (test targets only) comes first; otherwise the admin
// module's own session cookie is handed to the module, which owns the sessions table and decides revocation, so a
// rotated or revoked session stops working at once. A module that fails closed returns null.
export async function adminIdentity(): Promise<AdminIdentity | null> {
  const jar = await cookies();
  const { implementation } = await resolveAdapter("admin-auth");
  const fixture = await implementation.session(jar.get(mockSessionCookie)?.value);
  if (fixture) return fixture;
  const token = jar.get(adminSessionCookie)?.value;
  if (!token) return null;
  try {
    return await (await import("@/features/admin")).readAdminSession(token);
  } catch {
    return null;
  }
}
