import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import type { PoolClient } from "pg";
import { z } from "zod";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import type { AdminIdentity } from "@/lib/adapters/admin-auth";
import { withDatabase } from "@/lib/db/server";
import { system } from "./model";

export const cookie = "indigo_session";
const secureCookies = Boolean(process.env.VERCEL_ENV) || process.env.TARGET_KIND === "manual-test";
export const browserCookie = secureCookies ? "__Host-indigo_semi_browser" : "indigo_semi_browser";
export const opaque = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const mint = () => randomBytes(32).toString("base64url");
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const challenge = (value: string) => createHash("sha256").update(value).digest("base64url");
const lifetime = 8 * 3600;
const session = z.object({
  actor_id: z.uuid().nullable(), access_kind: z.enum(["admin", "maker"]).nullable(),
  provider: z.string().nullable(), subject: z.string().nullable(), run_id: z.string().nullable(),
  browser_hash: z.string().nullable(),
});

export async function localSession(token?: string, request?: Request) {
  if (!opaque.safeParse(token).success) return null;
  try {
    const row = await withDatabase(system, async (db) => {
      const { rows } = await db.query(`
        select s.actor_id, s.access_kind, s.provider, s.subject, s.run_id, s.browser_hash
        from sessions s left join acceptance_runs r on r.run_id = s.run_id
        where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now()
          and (s.run_id is null or (r.module = 'admin' and r.expires_at > now()))
      `, [hash(token!)]);
      return rows[0] ? session.parse(rows[0]) : null;
    });
    if (row?.run_id) {
      const incoming = request ?? new Request("http://localhost", { headers: await headers() });
      return authorizeFixture(incoming, "admin") ? row : null;
    }
    if (!row?.actor_id || !row.provider || !row.subject) return null;
    const browser = opaque.safeParse((await cookies()).get(browserCookie)?.value).data;
    if (!browser || row.browser_hash !== hash(browser)) return null;
    const role = await withDatabase({ kind: "guest", id: row.actor_id }, async (db) => {
      const { rows } = await db.query(`
        select p.access_kind from profiles p join profile_identities i on i.profile_id = p.id
        where p.id = $1 and i.auth_provider = $2 and i.auth_subject = $3 and p.active and i.active
      `, [row.actor_id, row.provider, row.subject]);
      return session.shape.access_kind.parse(rows[0]?.access_kind ?? null);
    });
    return role ? { ...row, access_kind: role } : null;
  } catch {
    return null;
  }
}

export async function readAdminSession(token: string): Promise<AdminIdentity | null> {
  const row = await localSession(token);
  return row?.actor_id && row.access_kind ? { id: row.actor_id, role: row.access_kind } : null;
}

export function cookieOptions(maxAge: number) {
  return { path: "/", httpOnly: true, secure: secureCookies, sameSite: "lax" as const, maxAge };
}

export async function issueSession<T extends AdminIdentity | null>(identity: T | ((db: PoolClient) => Promise<T>), options: {
  run?: string; provider?: string; subject?: string; browser?: string;
}) {
  const jar = await cookies();
  const previous = opaque.safeParse(jar.get(cookie)?.value).data;
  const token = mint();
  const browser = options.browser ? hash(options.browser) : null;
  const maxAge = options.run ? 3600 : lifetime;
  if (!options.run && !options.browser) throw new Error("A real session requires a bound browser.");
  const signedIn = await withDatabase(system, async (db) => {
    if (browser) await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["admin:browser:" + browser]);
    const staff = typeof identity === "function" ? await identity(db) : identity;
    await db.query(`
      update sessions set revoked_at = now()
      where revoked_at is null and (token_hash = $1 or browser_hash = $2)
    `, [previous ? hash(previous) : null, browser]);
    await db.query(`
      insert into sessions (token_hash, actor_id, access_kind, provider, subject, run_id, browser_hash, expires_at)
      values ($1,$2,$3,$4,$5,$6,$7,$8)
    `, [hash(token), staff?.id ?? null, staff?.role ?? null, options.provider ?? null,
      options.subject ?? null, options.run ?? null, browser, new Date(Date.now() + maxAge * 1000)]);
    return staff;
  });
  if (!options.run && options.browser) jar.set(browserCookie, options.browser, cookieOptions(maxAge));
  jar.set(cookie, token, cookieOptions(maxAge));
  return signedIn;
}
