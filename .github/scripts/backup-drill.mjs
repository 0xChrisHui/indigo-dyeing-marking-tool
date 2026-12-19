// Backup and restore drill for the shared TEST schema. It reads the source, restores into a throwaway local database
// and compares structure and row counts. It never prints connection values and never writes to the source database.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { remoteConnection } from "./migrate-schema.mjs";

const schema = "business_test";
const requiredNonEmpty = ["regions", "settings", "sample_designs", "_business_releases"];

export function sourceOptions(env = process.env) {
  // The source must be the validated direct test migrator connection, exactly as the migration workflow requires.
  return remoteConnection("test", "test", { ...env, SCHEMA_DATABASE_URL: env.SOURCE_DATABASE_URL });
}

export function scratchOptions(env = process.env) {
  const url = URL.parse(env.SCRATCH_DATABASE_URL ?? "");
  if (!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || url.username !== "postgres") {
    throw new Error("The scratch database must be a loopback postgres instance.");
  }
  return { connectionString: url.toString(), connectionTimeoutMillis: 5000 };
}

// libpq settings for pg_dump and pg_restore. The remote source keeps full certificate verification (libpq 16 or newer
// understands PGSSLROOTCERT=system); the loopback scratch database has no TLS. Connection values go through the
// environment only, never through arguments or output.
export function pgEnvironment(options, remote, base = process.env) {
  const url = new URL(options.connectionString);
  const { PGSSLROOTCERT: _inherited, ...inherited } = base;
  const ssl = remote ? { PGSSLMODE: "verify-full", PGSSLROOTCERT: "system" } : { PGSSLMODE: "disable" };
  return {
    ...inherited, PGHOST: url.hostname, PGPORT: url.port || "5432", PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1), ...ssl,
  };
}

// Everything is read from the system catalogs. Structure is compared as SHA-256 digests only, so nothing about the
// definitions is printed. Privileges are not compared: the dump uses --no-privileges, so GRANTs are a known limit of
// this drill (see the runbook).
const digest = (expression) => `encode(sha256(convert_to(coalesce(${expression}, ''), 'UTF8')), 'hex')`;

export async function snapshot(client) {
  // Catalog functions print object names with or without a schema prefix depending on the session's search_path. The
  // source role carries its own path and the scratch login does not, so fix the same path on both sides.
  await client.query("select set_config('search_path', $1, false)", [schema + ", pg_catalog"]);
  const tables = await client.query(`
    select c.oid, c.relname as name, c.relrowsecurity as rls,
      (select count(*)::int from pg_policy p where p.polrelid = c.oid) as policies,
      (select count(*)::int from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) as columns,
      ${digest(`(select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull::text || ':' ||
        coalesce(pg_get_expr(d.adbin, d.adrelid), ''), ',' order by a.attnum)
        from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped)`)} as column_digest,
      ${digest(`(select string_agg(k.conname || ':' || pg_get_constraintdef(k.oid), ',' order by k.conname)
        from pg_constraint k where k.conrelid = c.oid)`)} as constraint_digest,
      ${digest(`(select string_agg(pg_get_indexdef(i.indexrelid), ',' order by pg_get_indexdef(i.indexrelid))
        from pg_index i where i.indrelid = c.oid)`)} as index_digest,
      ${digest(`(select string_agg(p.polname || ':' || p.polcmd::text || ':' || p.polpermissive::text || ':' ||
        coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ':' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') || ':' ||
        (select coalesce(string_agg(r.rolname, ',' order by r.rolname), 'public') from pg_roles r where r.oid = any(p.polroles)),
        ',' order by p.polname) from pg_policy p where p.polrelid = c.oid)`)} as policy_digest,
      ${digest(`(select string_agg(pg_get_triggerdef(t.oid), ',' order by t.tgname)
        from pg_trigger t where t.tgrelid = c.oid and not t.tgisinternal)`)} as trigger_digest
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = $1 and c.relkind in ('r','p') order by c.relname
  `, [schema]);
  const result = {};
  for (const row of tables.rows) {
    const count = await client.query(`select count(*)::int as rows from ${schema}.${pg.escapeIdentifier(row.name)}`);
    result[row.name] = {
      rows: count.rows[0].rows, rls: row.rls, policies: row.policies, columns: row.columns,
      digests: {
        columns: row.column_digest, constraints: row.constraint_digest, indexes: row.index_digest,
        policies: row.policy_digest, triggers: row.trigger_digest,
      },
    };
  }
  return result;
}

// Row counts of the restored copy must lie between the counts taken before and after the dump (live tables may move
// while it runs); structure, row-level security and policies must match exactly.
export function compare(before, after, restored) {
  const problems = [];
  for (const name of new Set([...Object.keys(before), ...Object.keys(after), ...Object.keys(restored)])) {
    const first = before[name];
    const last = after[name];
    const copy = restored[name];
    if (!first || !last || !copy) { problems.push(name + ": table missing"); continue; }
    if (copy.columns !== first.columns || copy.rls !== first.rls || copy.policies !== first.policies) problems.push(name + ": structure differs");
    for (const kind of ["columns", "constraints", "indexes", "policies", "triggers"]) {
      if (copy.digests?.[kind] !== first.digests?.[kind] || first.digests?.[kind] !== last.digests?.[kind]) problems.push(name + ": " + kind + " differ");
    }
    if (copy.rows < Math.min(first.rows, last.rows) || copy.rows > Math.max(first.rows, last.rows)) problems.push(name + ": row count differs");
  }
  for (const name of requiredNonEmpty) if (!(restored[name]?.rows > 0)) problems.push(name + ": restored table is empty");
  return problems;
}

async function withClient(options, operation) {
  const client = new pg.Client(options);
  await client.connect();
  try { return await operation(client); } finally { await client.end(); }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === "server-major") {
    const major = await withClient(sourceOptions(), async (client) =>
      Math.floor(Number((await client.query("show server_version_num")).rows[0].server_version_num) / 10000));
    console.log(String(major));
  } else if (command === "snapshot-source") {
    console.log(JSON.stringify(await withClient(sourceOptions(), snapshot)));
  } else if (command === "snapshot-scratch") {
    console.log(JSON.stringify(await withClient(scratchOptions(), snapshot)));
  } else if (command === "dump") {
    const options = sourceOptions();
    execFileSync("pg_dump", ["--format=custom", "--no-owner", "--no-privileges", "--schema=" + schema, "--file=" + args[0]],
      { env: pgEnvironment(options, true), stdio: ["ignore", "ignore", "inherit"], timeout: 600_000 });
  } else if (command === "restore") {
    const options = scratchOptions();
    await withClient(options, async (client) => {
      for (const role of ["test_web", "test_worker", "test_migrator", "test_advisor"]) await client.query(`create role ${role} nologin`);
    });
    execFileSync("pg_restore", ["--exit-on-error", "--no-owner", "--no-privileges", "--dbname=" + new URL(options.connectionString).pathname.slice(1), args[0]],
      { env: pgEnvironment(options, false), stdio: ["ignore", "ignore", "inherit"], timeout: 600_000 });
  } else if (command === "compare") {
    const [before, after, restored] = args.map((file) => JSON.parse(readFileSync(file, "utf8")));
    const problems = compare(before, after, restored);
    const tables = Object.keys(restored).length;
    if (problems.length) {
      console.error("Backup drill failed:\n" + problems.join("\n"));
      process.exitCode = 1;
    } else {
      console.log("Backup drill passed: " + tables + " tables restored with matching structure and row counts.");
    }
  } else {
    throw new Error("Use server-major, snapshot-source, snapshot-scratch, dump, restore or compare.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.code ? "The drill database rejected the request. SQLSTATE " + error.code : error.message?.startsWith?.("Check") ||
      error.message?.startsWith?.("Configure") || error.message?.startsWith?.("The scratch") || error.message?.startsWith?.("Use ")
      ? error.message : "The backup drill failed.");
    process.exitCode = 1;
  });
}
