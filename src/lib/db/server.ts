import "server-only";
import { Pool, type PoolClient } from "pg";
import { assertNeonTarget } from "../environment";

type Actor = { kind: "system" | "admin" | "maker" | "guest"; id?: string };
let pool: Pool | undefined;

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

export async function withDatabase<T>(actor: Actor, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await applicationPool().connect();
  try {
    await client.query("begin");
    await client.query("set local search_path to business_test, pg_catalog");
    await client.query("set local statement_timeout = '8s'");
    const { rows } = await client.query<{ role: string; schema: string }>("select current_user as role, current_schema() as schema");
    if (rows[0]?.role !== "test_web" || rows[0].schema !== "business_test") {
      throw new Error("Check the effective test application role and schema.");
    }
    await client.query("select set_config('indigo.actor_kind', $1, true), set_config('indigo.actor_id', $2, true)", [actor.kind, actor.id ?? ""]);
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
