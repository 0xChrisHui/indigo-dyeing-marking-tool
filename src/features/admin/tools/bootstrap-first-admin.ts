import { readFileSync } from "node:fs";
import { Client } from "pg";
import { z } from "zod";
import { normalizeSubject } from "../adapters/auth-semi/subject.ts";

const confirmation = z.strictObject({
  eventId: z.uuid(),
  subject: z.string().refine((subject) => normalizeSubject(subject) === subject),
});

type Database = {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
};

class BootstrapError extends Error {}

export type BindingTarget = "test" | "production";
const targets = {
  test: { role: "test_migrator", schema: "business_test", url: "TEST_MIGRATOR_DATABASE_URL", host: "EXPECTED_DATABASE_HOST", database: "EXPECTED_DATABASE_NAME" },
  production: { role: "prod_migrator", schema: "business_prod", url: "PROD_MIGRATOR_DATABASE_URL", host: "PRODUCTION_DATABASE_HOST", database: "PRODUCTION_DATABASE_NAME" },
} as const;

export function connectionOptions(env: Readonly<Record<string, string | undefined>>, target: BindingTarget = "test") {
  const names = targets[target];
  const url = URL.parse(env[names.url] ?? "");
  const host = env[names.host];
  const database = env[names.database];
  if (!url || !host || host !== url.hostname || !/^[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(host) ||
      host.split(".")[0]?.endsWith("-pooler") || url.username !== names.role ||
      (url.port && url.port !== "5432") || !database || url.pathname !== "/" + database || url.hash ||
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      !["require", "verify-full"].includes(url.searchParams.get("sslmode") ?? "") ||
      [...url.searchParams.keys()].some((key) => !["sslmode", "channel_binding"].includes(key))) {
    throw new BootstrapError("Expected the direct Neon " + names.role + " connection with TLS.");
  }
  url.search = "";
  return { connectionString: url.toString(), ssl: { rejectUnauthorized: true }, enableChannelBinding: true, connectionTimeoutMillis: 5000 };
}

export async function bindFirstAdmin(db: Database, issuer: string, input: unknown, target: BindingTarget = "test") {
  const names = targets[target];
  const origin = URL.parse(issuer);
  const approved = confirmation.safeParse(input);
  if (!approved.success || !origin || origin.protocol !== "https:" || origin.username || origin.password || origin.search || origin.hash) {
    throw new BootstrapError("Expected the configured Semi issuer and a confirmed login audit event.");
  }
  const { eventId, subject } = approved.data;

  await db.query("begin");
  try {
    await db.query("set local lock_timeout = '5s'; set local statement_timeout = '15s'; set local search_path to " + names.schema + ", pg_catalog");
    const { rows: [identity] } = await db.query("select current_user as role, current_schema() as schema");
    if (identity?.role !== names.role || identity.schema !== names.schema) {
      throw new BootstrapError("Expected the " + target + " schema and its migration role.");
    }
    await db.query("lock table profiles, profile_identities in share row exclusive mode");
    const existing = await db.query(
      "select 1 from profiles where access_kind = 'admin' union all " +
      "select 1 from profile_identities where auth_provider = $1 and auth_subject = $2 limit 1",
      [issuer, subject],
    );
    if (existing.rowCount) throw new BootstrapError("An administrator or this identity already exists.");
    const login = await db.query(`
      select 1 from admin_activity
      where id = $1 and kind = 'semi_unregistered_subject' and run_id is null
        and subject_id = $2 and recorded_at between now() - interval '30 minutes' and now()
    `, [eventId, subject]);
    if (!login.rowCount) throw new BootstrapError("Confirmed login audit event is missing or expired.");
    const { rows: [profile] } = await db.query("insert into profiles (access_kind) values ('admin') returning id");
    const id = z.uuid().parse(profile?.id);
    await db.query("insert into profile_identities (profile_id, auth_provider, auth_subject) values ($1, $2, $3)", [id, issuer, subject]);
    await db.query(`
      insert into admin_activity (actor_id, subject_id, kind, reason, at)
      values ($1, $1, 'semi_first_admin_bound', $2, now())
    `, [id, eventId]);
    await db.query("commit");
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
}

async function main(target: BindingTarget) {
  if (process.stdin.isTTY) throw new BootstrapError("Pass the private confirmation JSON on standard input.");
  const input: unknown = JSON.parse(readFileSync(0, "utf8"));
  const db = new Client(connectionOptions(process.env, target));
  await db.connect();
  try {
    await bindFirstAdmin(db, process.env.SEMI_ISSUER ?? "", input, target);
  } finally {
    await db.end();
  }
}

if (import.meta.main) {
  // Production binding is explicit: run with --production, and never with the test variables.
  const target: BindingTarget = process.argv.includes("--production") ? "production" : "test";
  try {
    await main(target);
    console.log("First Semi administrator bound in " + targets[target].schema + ".");
  } catch (error) {
    console.error(error instanceof BootstrapError ? error.message : "First Semi administrator binding failed.");
    process.exitCode = 1;
  }
}
