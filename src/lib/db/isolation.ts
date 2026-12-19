import "server-only";
import { withDatabase } from "./server";

let last: { at: number; ok: boolean } | undefined;

// withDatabase already refuses a connection whose effective role or schema is not prod_web / business_prod, so a
// successful probe plus a matching database name proves the deployment reads and writes only its own project.
// The result is kept for a minute so a public health check cannot be used to keep the database awake.
export async function productionIsolation(now = Date.now()): Promise<boolean> {
  if (last && now - last.at < 60_000) return last.ok;
  const ok = await withDatabase({ kind: "guest" }, async (db) => {
    const { rows } = await db.query<{ database: string }>("select current_database() as database");
    return Boolean(process.env.EXPECTED_NEON_DATABASE) && rows[0]?.database === process.env.EXPECTED_NEON_DATABASE;
  }).catch(() => false);
  last = { at: now, ok };
  return ok;
}

export function resetIsolationCache() {
  last = undefined;
}
