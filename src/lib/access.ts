import "server-only";
import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { mockSessionCookie } from "./adapters/admin-auth/mock";
import { resolveAdapter } from "./adapters/resolver";

export function matchesSecret(candidate: string | null, expected: string | undefined): boolean {
  if (!candidate || !expected) return false;
  const left = Buffer.from(candidate);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function testTarget(): boolean {
  return process.env.VERCEL_ENV !== "production" && ["test", "manual-test"].includes(process.env.TARGET_KIND ?? "");
}

export function authorizeJobs(request: Request): boolean {
  if (!testTarget()) return false;
  const secret = process.env.JOBS_SHARED_SECRET;
  return Boolean(secret) && matchesSecret(request.headers.get("authorization"), "Bearer " + secret);
}

export async function adminIdentity() {
  const { implementation } = await resolveAdapter("admin-auth");
  return implementation.session((await cookies()).get(mockSessionCookie)?.value);
}
