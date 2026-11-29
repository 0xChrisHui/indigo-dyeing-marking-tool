import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";

export const fixtureSettings = z.strictObject({
  usRateCentsPerKg: z.int().min(0).max(100_000).optional(),
  pauseDays: z.int().min(0).max(365).optional(),
});
export const fixtureConfig = fixtureSettings.extend({ clock: z.iso.datetime(), cart: z.uuid(), preview: z.uuid() });

export async function readFixture(db: PoolClient, run?: string | null) {
  if (!run) return null;
  const { rows } = await db.query("select detail from order_events where acceptance_run = $1 and kind = 'fixture'", [run]);
  return rows[0] ? fixtureConfig.parse(rows[0].detail) : null;
}

export async function lockFixture(db: PoolClient, run: string) {
  await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["checkout:run:" + run]);
}
