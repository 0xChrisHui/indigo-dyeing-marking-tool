import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { adminIdentity, matchesSecret, testTarget } from "@/lib/access";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { parseIdentity, requireRun, type RunIdentity } from "@/lib/acceptance/runs";
import type { AdminIdentity } from "@/lib/adapters/admin-auth";
import type { PoolClient } from "pg";

export const fixtureModule = "content-library";
export const sessionCookie = "indigo_content_library";
export const system = { kind: "system" } as const;
export const fixedClock = "2026-01-05T00:00:00.000Z";
export type LibraryScope = { admin: AdminIdentity; run?: RunIdentity };
export const samplePrefix = (run?: RunIdentity) => run ? run.runId + "--" : null;
export const uploadOwner = (scope: LibraryScope) => scope.run?.owner ?? "content-library:" + scope.admin.id;
export const scopeClock = (run?: RunIdentity) => run ? new Date(fixedClock) : new Date();

function sessionMac(value: string, secret: string) {
  return createHmac("sha256", secret).update(fixtureModule + ":" + value).digest("base64url");
}

export function issueLibrarySession(identity: RunIdentity, secret: string) {
  const value = identity.runId + "." + identity.owner;
  return value + "." + sessionMac(value, secret);
}

export async function libraryRun(request?: Request) {
  const incoming = request ?? new Request("http://localhost", { headers: await headers() });
  const cookie = incoming.headers.get("cookie")?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(sessionCookie + "="))?.slice(sessionCookie.length + 1);
  const secret = process.env.JOBS_SHARED_SECRET;
  if (!cookie || !secret || !authorizeFixture(incoming, fixtureModule)) return undefined;
  const [runId, owner, mac, extra] = cookie.split(".");
  const identity = parseIdentity({ runId, owner });
  if (!identity || extra !== undefined || !matchesSecret(mac ?? null, sessionMac(identity.runId + "." + identity.owner, secret))) return undefined;
  return requireRun(fixtureModule, identity);
}

export async function libraryAdmin(request?: Request, readOnly = false): Promise<LibraryScope | undefined> {
  if (!testTarget() || !process.env.DATABASE_URL) return undefined;
  const origin = request?.headers.get("origin");
  if (origin && !sameOrigin(request, origin)) return undefined;
  const admin = await adminIdentity();
  if (admin?.role !== "admin") return undefined;
  const run = await libraryRun(request);
  if (process.env.TARGET_KIND === "test" && !run && !readOnly) return undefined;
  return { admin, run };
}

export function sameOrigin(request: Request | undefined, origin: string) {
  if (!request) return false;
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (host) url.host = host;
  return origin === url.origin;
}

export async function lockRun(db: PoolClient, run: RunIdentity | undefined) {
  if (!run) return true;
  await db.query("select pg_advisory_xact_lock_shared(hashtextextended($1, 0))", [run.runId]);
  const result = await db.query(`
    select 1 from acceptance_runs where run_id = $1 and owner = $2 and module = $3 and expires_at > now()
  `, [run.runId, run.owner, fixtureModule]);
  return result.rowCount === 1;
}

export function notFoundResponse() {
  return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
}
