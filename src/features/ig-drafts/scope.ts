import "server-only";
import { createHmac } from "node:crypto";
import { cookies, headers } from "next/headers";
import type { PoolClient } from "pg";
import { adminIdentity, matchesSecret, testTarget } from "@/lib/access";
import { acceptanceCookie } from "@/lib/acceptance/token";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { parseIdentity, requireRun, type RunIdentity } from "@/lib/acceptance/runs";
import { sameOrigin } from "@/features/content-library/scope";
import { fixedClock } from "./model";

export { sameOrigin };
export const fixtureModule = "ig-drafts";
export const sessionCookie = "indigo_ig_drafts";
export const system = { kind: "system" } as const;
export type DraftScope = { actor: { kind: "admin"; id: string }; run?: RunIdentity };

function sessionMac(value: string, secret: string) {
  return createHmac("sha256", secret).update(fixtureModule + ":" + value).digest("base64url");
}

export function issueDraftSession(run: RunIdentity, secret: string) {
  const value = run.runId + "." + run.owner;
  return value + "." + sessionMac(value, secret);
}

export async function draftAdmin(request?: Request): Promise<DraftScope | undefined> {
  if (!testTarget() || !process.env.DATABASE_URL) return undefined;
  const origin = request?.headers.get("origin");
  if (origin && !sameOrigin(request, origin)) return undefined;
  if (request?.headers.get("sec-fetch-site") === "cross-site") return undefined;
  const admin = await adminIdentity();
  if (admin?.role !== "admin") return undefined;
  const actor = { kind: "admin", id: admin.id } as const;
  if (process.env.TARGET_KIND === "manual-test") return { actor };
  const jar = await cookies();
  const value = jar.get(sessionCookie)?.value;
  const secret = process.env.JOBS_SHARED_SECRET;
  if (!value && !jar.has(acceptanceCookie)) return { actor };
  if (!value || !secret) return undefined;
  const incoming = request ?? new Request("http://localhost", { headers: await headers() });
  if (!authorizeFixture(incoming, fixtureModule)) return undefined;
  const [runId, owner, mac, extra] = value.split(".");
  const run = parseIdentity({ runId, owner });
  if (!run || extra !== undefined || !matchesSecret(mac ?? null, sessionMac(run.runId + "." + run.owner, secret))) return undefined;
  const registered = await requireRun(fixtureModule, run);
  return registered ? { actor, run: registered } : undefined;
}

export function scopeClock(run?: RunIdentity) {
  return run ? new Date(fixedClock) : new Date();
}

export async function lockRun(db: PoolClient, runId: string | undefined, owner?: string) {
  if (!runId) return true;
  await db.query("select pg_advisory_xact_lock_shared(hashtextextended($1, 0))", [runId]);
  const result = await db.query(`
    select 1 from acceptance_runs where run_id = $1 and module = $2 and expires_at > now()
      and ($3::text is null or owner = $3)
  `, [runId, fixtureModule, owner ?? null]);
  return result.rowCount === 1;
}
