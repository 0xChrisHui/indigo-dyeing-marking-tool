import "server-only";
import { Pool, type PoolClient } from "pg";
import { usesDisposableSchema } from "../acceptance/mode";
import { assertNeonTarget, isProduction } from "../environment";

type Actor = { kind: "system" | "admin" | "maker" | "guest"; id?: string };
let pool: Pool | undefined;

export const referenceSchema = "business_test";
// The production deployment runs in its own Neon project, schema and application role.
const productionSchema = "business_prod";
const baseSchema = () => (isProduction(process.env) ? productionSchema : referenceSchema);
const applicationRole = () => (isProduction(process.env) ? "prod_web" : "test_web");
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

export { usesDisposableSchema };

async function readySlot(client: PoolClient, revision: string): Promise<string | undefined> {
  const { rows } = await client.query<{ schema_name: string }>(
    "select schema_name from pr_schemas where sha = $1 and status = 'ready' and expires_at > now()", [revision]);
  const slot = rows[0]?.schema_name;
  return slot && slotPattern.test(slot) ? slot : undefined;
}

async function resolveSchema(client: PoolClient): Promise<string> {
  if (!usesDisposableSchema()) return baseSchema();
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
    await client.query("set local search_path to " + baseSchema() + ", pg_catalog");
    // Set the budget first: waiting for a slot's lock behind a teardown counts against it, so a request fails fast
    // with a timeout instead of holding one of the few pooled connections.
    await client.query("set local statement_timeout = '8s'");
    // The slot registry is readable only by the system actor, so look it up as system and then act as the caller.
    await client.query("select set_config('indigo.actor_kind', 'system', true), set_config('indigo.actor_id', '', true)");
    const schema = await resolveSchema(client);
    if (schema !== baseSchema()) await client.query("set local search_path to " + schema + ", pg_catalog");
    await client.query("select set_config('indigo.actor_kind', $1, true), set_config('indigo.actor_id', $2, true)", [actor.kind, actor.id ?? ""]);
    const { rows } = await client.query<{ role: string; schema: string }>("select current_user as role, current_schema() as schema");
    if (rows[0]?.role !== applicationRole() || rows[0].schema !== schema) {
      throw new Error(isProduction(process.env) ? "Check the effective production application role and schema." : "Check the effective test application role and schema.");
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
