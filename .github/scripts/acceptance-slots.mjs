import { readFileSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { migrationName, validTimestamp } from "./guard.mjs";
import { assertTables, checkSeed, connect, safeMigration } from "./migrate-schema.mjs";

// Disposable acceptance schemas. The maintainer pre-creates empty schemas pr_slot_01 .. pr_slot_20 owned by the
// migration role (that role has no database-level CREATE, so it cannot make new schemas). The trusted workflow
// claims a slot for one test deployment, replays every migration into it, adds purge rights that exist nowhere
// else, and empties it again when the deployment is done or the slot expires.
export const slotPattern = /^pr_slot_[0-9]{2}$/;
const shaPattern = /^[a-f0-9]{40}$/;
export const slotHours = 6;
export const staleMinutes = 60;
const roles = ["test_web", "test_worker"];

const quote = (name) => '"' + name.replaceAll('"', '""') + '"';

// The application takes the shared form of this lock for every request inside a slot, so clearing or rebuilding a
// slot waits for requests in flight and a request can never run against a slot that was reassigned under it.
export async function lockSlot(client, slot) {
  await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["acceptance-slot:" + slot]);
}

function requireSlot(slot) {
  if (!slotPattern.test(slot)) throw new Error("Use a pr_slot_NN schema name.");
  return slot;
}

// Names, timestamps and order are checked here; the SQL itself is checked by safeMigration while applying.
export function validateMigrations(files) {
  if (!files.length) throw new Error("Provide the migrations to replay.");
  const seen = new Set();
  const names = files.map(({ name }) => name);
  if (names.join("\n") !== [...names].sort().join("\n")) throw new Error("Replay migrations in file name order.");
  for (const { name } of files) {
    const match = migrationName.exec(name);
    if (!match || !validTimestamp(match[1]) || seen.has(match[1])) throw new Error("Unexpected migration file name: " + name);
    seen.add(match[1]);
  }
}

export async function ensureSlots(client) {
  await client.query("insert into pr_schemas (schema_name) select nspname from pg_namespace where nspname ~ '^pr_slot_[0-9]{2}$' on conflict do nothing");
}

export async function clearSlot(client, slot) {
  requireSlot(slot);
  const { rows } = await client.query(
    "select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = $1 and c.relkind in ('r', 'p')", [slot]);
  for (const { relname } of rows) await client.query("drop table " + quote(slot) + "." + quote(relname) + " cascade");
}

export async function reap(client, now) {
  const { rows } = await client.query("select schema_name from pr_schemas where status <> 'free' and expires_at <= $1", [now]);
  for (const { schema_name: slot } of rows) {
    await lockSlot(client, slot);
    await clearSlot(client, slot);
    await client.query("update pr_schemas set status = 'free', sha = null, expires_at = null, updated_at = $2 where schema_name = $1", [slot, now]);
  }
  return rows.length;
}

// One slot per revision. A slot that is already ready for the same revision is reused untouched, so running the
// workflow again never wipes fixtures that tests are using; only an unfinished build is redone.
export async function claim(client, sha, now, hours = slotHours) {
  if (!shaPattern.test(sha)) throw new Error("Use a full 40-character revision.");
  const expires = new Date(now.getTime() + hours * 3_600_000);
  const existing = await client.query("select schema_name, status, expires_at from pr_schemas where sha = $1", [sha]);
  let slot = existing.rows[0]?.schema_name;
  if (!slot) {
    const free = await client.query("select schema_name from pr_schemas where status = 'free' order by schema_name limit 1 for update");
    slot = free.rows[0]?.schema_name;
  }
  if (!slot) {
    // Every push to a pull request and to integration takes a slot, and only the last head of a closed pull request is
    // released, so earlier heads linger until their lease ends. When none is free, recycle the least recently used slot
    // that is old enough for its tests to be certainly finished (an e2e run lasts at most 60 minutes).
    const cutoff = new Date(now.getTime() - staleMinutes * 60_000);
    const stale = await client.query(
      "select schema_name from pr_schemas where status <> 'free' and updated_at <= $1 order by updated_at limit 1 for update", [cutoff]);
    slot = stale.rows[0]?.schema_name;
  }
  if (!slot) throw new Error("No free acceptance schema slot; wait for one to expire or release one.");
  requireSlot(slot);
  await lockSlot(client, slot);
  const current = existing.rows[0];
  if (current?.status === "ready" && new Date(current.expires_at).getTime() > now.getTime()) {
    // Renew the lease so a rerun close to the deadline cannot publish success for a slot about to expire.
    await client.query("update pr_schemas set expires_at = $2, updated_at = $3 where schema_name = $1", [slot, expires, now]);
    return { slot, reuse: true };
  }
  await clearSlot(client, slot);
  await client.query("update pr_schemas set status = 'building', sha = $2, expires_at = $3, updated_at = $4 where schema_name = $1", [slot, sha, expires, now]);
  return { slot, reuse: false };
}

// Purge rights exist only inside a slot: DELETE plus a policy limited to the system actor, on every table.
async function grantPurge(client, slot) {
  const { rows } = await client.query(
    "select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = $1 and c.relkind in ('r', 'p')", [slot]);
  for (const { relname } of rows) {
    const table = quote(slot) + "." + quote(relname);
    await client.query("grant delete on " + table + " to " + roles.join(", "));
    await client.query("create policy acceptance_purge on " + table + " for delete to " + roles.join(", ") +
      " using (current_setting('indigo.actor_kind', true) = 'system')");
  }
}

export async function build(client, { slot, sha, files, now, seed }) {
  requireSlot(slot);
  validateMigrations(files);
  await client.query("set local search_path to " + slot + ", pg_catalog");
  for (const { name, source } of files) {
    try {
      await client.query(safeMigration(source, name, "test"));
    } catch (error) {
      throw new Error("Slot migration failed: " + name + " SQLSTATE " + (error.code ?? "validation"));
    }
  }
  // Reference data (regions, rates, sample rows) that fixtures refer to. The seed comes from the trusted checkout and
  // must pass the same literal-only check the integration migrator applies.
  if (seed && checkSeed(seed)) await client.query(seed);
  await grantPurge(client, slot);
  await assertTables(client, slot, "test");
  await client.query("set local search_path to business_test, pg_catalog");
  await client.query("update pr_schemas set status = 'ready', updated_at = $2 where schema_name = $1 and sha = $3", [slot, now, sha]);
}

export async function release(client, sha) {
  if (!shaPattern.test(sha)) throw new Error("Use a full 40-character revision.");
  const { rows } = await client.query("select schema_name from pr_schemas where sha = $1", [sha]);
  for (const { schema_name: slot } of rows) {
    await lockSlot(client, slot);
    await clearSlot(client, slot);
    await client.query("update pr_schemas set status = 'free', sha = null, expires_at = null, updated_at = now() where schema_name = $1", [slot]);
  }
  return rows.length;
}

export async function run(client, command, { sha, files, now, seed }, { local = false } = {}) {
  await client.query("begin");
  try {
    await client.query("set local lock_timeout = '110s'");
    await client.query("set local statement_timeout = '120s'");
    if (local) await client.query("set local role test_migrator");
    await client.query("set local search_path to business_test, pg_catalog");
    const identity = (await client.query("select current_user as role, current_schema() as schema")).rows[0];
    if (identity.role !== "test_migrator" || identity.schema !== "business_test") throw new Error("Check effective schema and migration role");
    await client.query("select pg_advisory_xact_lock(hashtextextended('acceptance-slots', 0))");
    await ensureSlots(client);
    let result;
    if (command === "build") {
      await reap(client, now);
      const claimed = await claim(client, sha, now);
      if (!claimed.reuse) await build(client, { slot: claimed.slot, sha, files, now, seed });
      result = claimed.slot;
    } else if (command === "release") result = await release(client, sha);
    else if (command === "reap") result = await reap(client, now);
    else throw new Error("Choose build, release or reap.");
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  }
}

function readFiles(directory) {
  return readdirSync(directory).filter((name) => name.endsWith(".sql")).sort()
    .map((name) => ({ name, source: readFileSync(directory + "/" + name, "utf8") }));
}

if (process.argv[2] && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [command, sha, directory] = process.argv.slice(2);
    const client = connect(process.env.ACCEPTANCE_TARGET === "local" ? "local" : "test", "test");
    await client.connect();
    try {
      const seed = command === "build" ? readFileSync("supabase/seed.sql", "utf8") : undefined;
      const result = await run(client, command, { sha, files: command === "build" ? readFiles(directory) : [], now: new Date(), seed },
        { local: process.env.ACCEPTANCE_TARGET === "local" });
      console.log(command === "build" ? "ready " + result : command + " " + result);
    } finally {
      await client.end();
    }
  } catch (error) {
    console.error(error.code ? "Database rejected the request. SQLSTATE " + error.code : error.message);
    process.exitCode = 1;
  }
}
