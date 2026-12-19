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

function pgEnvironment(options, ssl) {
  const url = new URL(options.connectionString);
  return {
    ...process.env, PGHOST: url.hostname, PGPORT: url.port || "5432", PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1), ...(ssl ? { PGSSLMODE: "require" } : {}),
  };
}

export async function snapshot(client) {
  const tables = await client.query(`
    select c.relname as name, c.relrowsecurity as rls,
      (select count(*)::int from pg_policy p where p.polrelid = c.oid) as policies,
      (select count(*)::int from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) as columns
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = $1 and c.relkind in ('r','p') order by c.relname
  `, [schema]);
  const result = {};
  for (const row of tables.rows) {
    const count = await client.query(`select count(*)::int as rows from ${schema}.${pg.escapeIdentifier(row.name)}`);
    result[row.name] = { rows: count.rows[0].rows, rls: row.rls, policies: row.policies, columns: row.columns };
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
