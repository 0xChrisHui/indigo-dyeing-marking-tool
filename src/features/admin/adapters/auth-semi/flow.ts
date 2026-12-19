import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { adapterMode } from "@/lib/adapters/config";
import { externalFetch } from "@/lib/adapters/resolver";
import type { AdminIdentity } from "@/lib/adapters/admin-auth";
import { withDatabase } from "@/lib/db/server";
import { trustedRelay } from "@/lib/routing";
import { sameOrigin } from "@/features/customize/http";
import type { Staff } from "../../access";
import { findInvitation, InvitationUnavailable, redeemInvitation } from "../../invitations";
import { activity, findFixture, system } from "../../model";
import { browserCookie, challenge, cookie, cookieOptions, hash, issueSession, localSession, mint, opaque } from "../../sessions";
import { normalizeSubject } from "./subject";

export const acceptancePath = "/api/admin/orders/acceptance";
const callbackPath = "/auth/semi/callback";
const scopedClient = "fixture-client";
const lifetime = 600;
const role = z.object({ id: z.uuid(), role: z.enum(["admin", "maker"]) });
const safeHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export class SemiRejection extends Error {
  constructor(readonly status: 400 | 403 | 404) { super("Semi login could not be completed."); }
}

function https(value: string | undefined) {
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash ? url : null;
  } catch {
    return null;
  }
}

export function config() {
  if (adapterMode("admin-auth", process.env) !== "sandbox" || process.env.ADMIN_AUTH_PROVIDER !== "semi") return null;
  const provider = process.env.SEMI_ISSUER;
  const issuer = https(provider);
  const redirect = process.env.SEMI_REDIRECT_URI;
  const callback = https(redirect);
  const frontend = process.env.SEMI_FRONTEND_URL ? https(process.env.SEMI_FRONTEND_URL) : issuer;
  const client = process.env.SEMI_CLIENT_ID;
  const secret = process.env.SEMI_CLIENT_SECRET;
  if (!issuer || !provider || !frontend || !callback || callback.pathname !== callbackPath || !redirect || !client || !secret) return null;
  return { issuer, provider, frontend, redirect, callback, client, secret };
}

export function invitationOrigin(staff: Staff) {
  if (staff.fixture) return staff.fixture.semi_subject ? staff.fixture.origin : undefined;
  return config()?.callback.origin;
}

function matchesRealOrigin(request: Request, publicOrigin: string) {
  if (sameOrigin(request, publicOrigin)) return true;
  const branchHost = process.env.VERCEL_BRANCH_URL;
  // The relay uses the stable branch Host for TLS and Vercel preview routing.
  return process.env.VERCEL_ENV === "preview" && Boolean(branchHost) &&
    trustedRelay(request.headers, process.env.EDGE_PROXY_SECRET) &&
    sameOrigin(request, "https://" + branchHost);
}

async function mode(request?: Request, phase: "authorize" | "callback" = "authorize") {
  const jar = await cookies();
  if (process.env.TARGET_KIND === "test") {
    const sessionCookie = jar.get(cookie)?.value;
    const fixture = await localSession(sessionCookie, request);
    if (!fixture?.run_id) {
      // The winning callback may already have revoked this browser's guest session.
      const signedCallback = phase === "callback" && request && opaque.safeParse(sessionCookie).success &&
        authorizeFixture(request, "admin");
      throw new SemiRejection(signedCallback ? 400 : 404);
    }
    const found = await findFixture(fixture.run_id);
    if (!found?.semi_subject || (request && !sameOrigin(request, found.origin))) throw new SemiRejection(404);
    return { kind: "fixture", run: fixture.run_id, fixture: found, now: found.clock } as const;
  }
  const real = config();
  if (!real || (request && !matchesRealOrigin(request, real.callback.origin))) throw new SemiRejection(404);
  return { kind: "real", real, now: new Date() } as const;
}

function noDuplicates(params: URLSearchParams) {
  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (seen.has(key)) throw new SemiRejection(400);
    seen.add(key);
  }
}

export function callbackParameters(params: URLSearchParams) {
  noDuplicates(params);
  const state = opaque.safeParse(params.get("state")).data;
  const code = z.string().regex(/^[!-~]{1,2048}$/).safeParse(params.get("code")).data;
  if (!state || !code || params.has("error")) throw new SemiRejection(400);
  return { state, code };
}

function callbackUri(origin: string) { return new URL(callbackPath, origin).href; }

export async function begin(request?: Request, inviteToken?: string) {
  const access = await mode(request);
  const jar = await cookies();
  const previous = opaque.safeParse(jar.get(browserCookie)?.value).data;
  const bound = previous ?? mint();
  const state = mint();
  const verifier = mint();
  const expiry = new Date(access.now.getTime() + lifetime * 1000);
  const isMock = access.kind === "fixture";
  if (isMock && !request) throw new SemiRejection(404);
  const inviteId = inviteToken
    ? await findInvitation(inviteToken, isMock ? access.run : null, isMock ? access.now : null)
    : null;
  const origin = isMock ? access.fixture.origin : "";
  const authorize = isMock ? new URL(acceptancePath + "/semi/authorize", origin) : new URL("/oauth/authorize", access.real.frontend);
  authorize.search = new URLSearchParams({
    response_type: "code", client_id: isMock ? scopedClient : access.real.client,
    redirect_uri: isMock ? callbackUri(origin) : access.real.redirect,
    scope: "openid profile", state, code_challenge: challenge(verifier), code_challenge_method: "S256",
  }).toString();
  await withDatabase(system, (db) => db.query(`
    insert into auth_login_states (state_hash, browser_hash, verifier, run_id, expires_at, semi_invite_id)
    values ($1,$2,$3,$4,$5,$6)
  `, [hash(state), hash(bound), verifier, isMock ? access.run : null, expiry, inviteId]));
  const signedIn = !isMock && previous && await localSession(jar.get(cookie)?.value, request);
  if (!signedIn) jar.set(browserCookie, bound, cookieOptions(lifetime));
  return authorize;
}

export async function authorizeMock(request: Request) {
  if (!authorizeFixture(request, "admin")) throw new SemiRejection(404);
  const access = await mode(request);
  if (access.kind !== "fixture") throw new SemiRejection(404);
  const url = new URL(request.url);
  const query = url.searchParams;
  noDuplicates(query);
  const state = opaque.safeParse(query.get("state")).data;
  const digest = opaque.safeParse(query.get("code_challenge")).data;
  const browser = opaque.safeParse((await cookies()).get(browserCookie)?.value).data;
  const redirect = callbackUri(access.fixture.origin);
  if (!state || !digest || !browser || query.get("code_challenge_method") !== "S256" ||
      query.get("redirect_uri") !== redirect || query.get("client_id") !== scopedClient ||
      query.get("response_type") !== "code") throw new SemiRejection(400);
  const code = mint();
  const { rowCount } = await withDatabase(system, (db) => db.query(`
    update auth_login_states set mock_code_hash = $5, mock_challenge = $6, mock_code_expires = $7
    where state_hash = $1 and browser_hash = $2 and run_id = $3 and expires_at > $4
      and consumed_at is null and mock_code_hash is null
  `, [hash(state), hash(browser), access.run, access.now, hash(code), digest, new Date(access.now.getTime() + 120_000)]));
  if (!rowCount) throw new SemiRejection(400);
  const callback = new URL(redirect);
  callback.search = new URLSearchParams({ state, code }).toString();
  return callback;
}

async function subjectFromReal(real: NonNullable<ReturnType<typeof config>>, code: string, verifier: string) {
  const form = new URLSearchParams({
    grant_type: "authorization_code", code, code_verifier: verifier, client_id: real.client,
    client_secret: real.secret, redirect_uri: real.redirect,
  });
  const token = await externalFetch("admin-auth", new URL("/oauth/token", real.issuer), real.issuer.origin, {
    method: "POST", body: form, headers: { Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!token.ok) throw new SemiRejection(400);
  const bearer = z.object({ access_token: z.string().regex(/^[!-~]{1,8192}$/) }).parse(await token.json());
  const result = await externalFetch("admin-auth", new URL("/oauth/userinfo", real.issuer), real.issuer.origin, {
    method: "GET", headers: { Accept: "application/json", Authorization: "Bearer " + bearer.access_token },
    cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!result.ok) throw new SemiRejection(400);
  const sub = normalizeSubject(z.object({ sub: z.unknown() }).parse(await result.json()).sub);
  if (!sub) throw new SemiRejection(400);
  return sub;
}

async function registered(provider: string, sub: string) {
  return withDatabase({ kind: "admin" }, async (db) => {
    const { rows } = await db.query(`
      select p.id, p.access_kind as role from profiles p join profile_identities i on i.profile_id = p.id
      where i.auth_provider = $1 and i.auth_subject = $2 and p.active and i.active
    `, [provider, sub]);
    return rows[0] ? role.parse(rows[0]) : null;
  });
}

export async function complete(request: Request): Promise<AdminIdentity> {
  const url = new URL(request.url);
  const { state, code } = callbackParameters(url.searchParams);
  const access = await mode(request, "callback");
  const browser = opaque.safeParse((await cookies()).get(browserCookie)?.value).data;
  if (!browser) throw new SemiRejection(400);
  const isMock = access.kind === "fixture";
  const run = isMock ? access.run : undefined;
  const consumed = await withDatabase(system, (db) => db.query(`
    update auth_login_states set consumed_at = $4
    where state_hash = $1 and browser_hash = $2 and run_id is not distinct from $3::text
      and consumed_at is null and expires_at > $4
    returning verifier, semi_invite_id
  `, [hash(state), hash(browser), run ?? null, access.now]));
  const verifier = opaque.safeParse(consumed.rows[0]?.verifier).data;
  if (!verifier) throw new SemiRejection(400);
  const inviteId = z.uuid().nullable().parse(consumed.rows[0]?.semi_invite_id);

  let identity: AdminIdentity | null = null;
  let realSubject: string | undefined;
  try {
    if (isMock) {
      const fault = access.fixture.semi_fault;
      const exchangeVerifier = fault === "wrong-verifier" ? mint() : verifier;
      const simulatedTime = fault === "expired-code" ? new Date(access.now.getTime() + 120_000) : access.now;
      const redirect = fault === "redirect-mismatch" ? "/invalid" : callbackUri(access.fixture.origin);
      const accepted = await withDatabase(system, (db) => db.query(`
        update auth_login_states set mock_code_consumed_at = $4
        where state_hash = $1 and mock_code_hash = $2 and mock_challenge = $3
          and mock_code_expires > $4 and mock_code_consumed_at is null and $5::text = $6::text
      `, [hash(state), hash(code), challenge(exchangeVerifier), simulatedTime, redirect, callbackUri(access.fixture.origin)]));
      if (!accepted.rowCount) throw new SemiRejection(400);
      if (access.fixture.semi_subject === "registered") identity = { id: access.fixture.actor_id, role: "admin" };
    } else {
      realSubject = await subjectFromReal(access.real, code, verifier);
      if (!inviteId) identity = await registered(access.real.provider, realSubject);
    }
  } catch {
    await withDatabase(system, (db) => activity(db, {
      run, kind: "semi_exchange_rejected", at: access.now, reason: isMock ? access.fixture.semi_fault ?? "invalid-code" : "exchange-failed",
    }));
    throw new SemiRejection(400);
  }
  if (inviteId) {
    if (isMock) {
      if (identity) throw new InvitationUnavailable();
      return issueSession((db) => redeemInvitation(db, inviteId, { run: access.run, time: access.now }), {
        run, browser, provider: "fixture-semi", subject: "unregistered",
      });
    }
    if (!realSubject) throw new SemiRejection(400);
    const proof = { provider: access.real.provider, subject: realSubject };
    return issueSession((db) => redeemInvitation(db, inviteId, proof), { ...proof, browser });
  }
  if (!identity) {
    // Real logins keep the provider subject so the maintainer can register it by hand; fixture runs record nothing extra.
    await withDatabase(system, (db) => activity(db, { run, kind: "semi_unregistered_subject", at: access.now, subject: isMock ? undefined : realSubject }));
    throw new SemiRejection(403);
  }
  await issueSession(identity, {
    run, browser, provider: isMock ? "fixture-semi" : access.real.provider,
    subject: isMock ? "registered" : realSubject,
  });
  return identity;
}

export function semiRedirect(location: URL | string, status: 302 | 303) {
  return new Response(null, { status, headers: { ...safeHeaders, Location: String(location) } });
}

export function semiError(error: unknown) {
  if (error instanceof InvitationUnavailable) {
    return new Response(error.message, {
      status: 403, headers: { ...safeHeaders, "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  const status = error instanceof SemiRejection ? error.status : 400;
  const text = status === 403 ? "This account is not allowed." : "Semi login could not be completed.";
  return new Response(text, { status, headers: { ...safeHeaders, "Content-Type": "text/plain; charset=utf-8" } });
}
