import "server-only";
import { Pool, type PoolClient } from "pg";
import { assertNeonTarget } from "../environment";

type Actor = { kind: "system" | "admin" | "maker" | "guest"; id?: string };
let pool: Pool | undefined;

export const referenceSchema = "business_test";
const slotPattern = /^pr_slot_[0-9]{2}$/;
const revisionPattern = /^[a-f0-9]{40}$/;

function applicationPool() {
  const url = assertNeonTarget(process.env);
  if (!pool) {
    const tls = Boolean(process.env.VERCEL_ENV);
    if (tls) url.search = "";
    pool = new Pool({
      connectionString: url.toString(), ssl: tls ? { rejectUnauthorized: true } : false,
      max: 3, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10_000,
    });
  }
  return pool;
}

// An automatic test preview may run in a disposable per-revision schema (a "slot") that the trusted workflow filled
// for exactly this revision. The mode is opt-in, never applies to production or manual-test, and never falls back.
export function usesDisposableSchema(env: Readonly<Record<string, string | undefined>> = process.env) {
  return env.ACCEPTANCE_SCHEMA_MODE === "disposable" && env.TARGET_KIND === "test" && env.VERCEL_ENV === "preview";
}

async function readySlot(client: PoolClient, revision: string): Promise<string | undefined> {
  const { rows } = await client.query<{ schema_name: string }>(
    "select schema_name from pr_schemas where sha = $1 and status = 'ready' and expires_at > now()", [revision]);
  const slot = rows[0]?.schema_name;
  return slot && slotPattern.test(slot) ? slot : undefined;
}

async function resolveSchema(client: PoolClient): Promise<string> {
  if (!usesDisposableSchema()) return referenceSchema;
  const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? "";
  if (!revisionPattern.test(revision)) throw new Error("Expose the deployment revision to use a disposable test schema.");
  const slot = await readySlot(client, revision);
  if (!slot) throw new Error("No ready disposable test schema for this revision.");
  // Hold the slot's shared lock until this transaction ends. The slot manager takes the exclusive form before it
  // clears or rebuilds a slot, so it waits for requests in flight; then confirm the slot still belongs to us.
  await client.query("select pg_advisory_xact_lock_shared(hashtextextended($1, 0))", ["acceptance-slot:" + slot]);
  if ((await readySlot(client, revision)) !== slot) throw new Error("The disposable test schema changed; retry the request.");
  return slot;
}

export async function withDatabase<T>(actor: Actor, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await applicationPool().connect();
  try {
    await client.query("begin");
    await client.query("set local search_path to " + referenceSchema + ", pg_catalog");
    // The slot registry is readable only by the system actor, so look it up as system and then act as the caller.
    await client.query("select set_config('indigo.actor_kind', 'system', true), set_config('indigo.actor_id', '', true)");
    const schema = await resolveSchema(client);
    if (schema !== referenceSchema) await client.query("set local search_path to " + schema + ", pg_catalog");
    await client.query("select set_config('indigo.actor_kind', $1, true), set_config('indigo.actor_id', $2, true)", [actor.kind, actor.id ?? ""]);
    await client.query("set local statement_timeout = '8s'");
    const { rows } = await client.query<{ role: string; schema: string }>("select current_user as role, current_schema() as schema");
    if (rows[0]?.role !== "test_web" || rows[0].schema !== schema) {
      throw new Error("Check the effective test application role and schema.");
    }
    const result = await operation(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
