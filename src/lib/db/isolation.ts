import "server-only";
import { withDatabase } from "./server";

const keep = { ok: 5 * 60_000, failed: 60_000 } as const;
let last: { at: number; ok: boolean } | undefined;

// withDatabase already refuses a connection whose effective role or schema is not prod_web / business_prod. On top of
// that the database name must match the pinned one and its settings must carry deployment_scope = "production"
// (written by the production seed), so a production deployment pointed at a test database reports false.
// A good answer is kept for five minutes and a bad one for one, so a public health check cannot keep the database
// awake. Only the verdict leaves this module, never the value read.
export async function productionIsolation(now = Date.now()): Promise<boolean> {
  if (last && now - last.at < (last.ok ? keep.ok : keep.failed)) return last.ok;
  const ok = await withDatabase({ kind: "system" }, async (db) => {
    const { rows } = await db.query<{ database: string; scope: string | null }>(`
      select current_database() as database,
        (select value #>> '{}' from settings where setting_key = 'deployment_scope') as scope
    `);
    return Boolean(process.env.EXPECTED_NEON_DATABASE) && rows[0]?.database === process.env.EXPECTED_NEON_DATABASE &&
      rows[0]?.scope === "production";
  }).catch(() => false);
  last = { at: now, ok };
  return ok;
}

export function resetIsolationCache() {
  last = undefined;
}
