import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { withDatabase } from "@/lib/db/server";

export const system = { kind: "system" } as const;
export const day = 86_400_000;
export const fixtureRow = z.object({
  run_id: z.string(), owner_key: z.string(), origin: z.url(), actor_id: z.uuid(), clock: z.date(),
  semi_subject: z.enum(["registered", "unregistered"]).nullable(),
  semi_fault: z.enum(["expired-code", "wrong-verifier", "redirect-mismatch"]).nullable(),
  order_ids: z.uuid().array(), upload_id: z.uuid().nullable(), preview_id: z.uuid().nullable(),
  settings: z.record(z.string(), z.unknown()),
});
export type Fixture = z.infer<typeof fixtureRow>;

export async function getFixture(db: PoolClient, run: string) {
  const { rows } = await db.query("select * from admin_fixture_runs where run_id = $1", [run]);
  return rows[0] ? fixtureRow.parse(rows[0]) : null;
}

export function findFixture(run: string) {
  return withDatabase(system, (db) => getFixture(db, run));
}

export async function activity(db: PoolClient, event: {
  run?: string; actor?: string; subject?: string; kind: string; reason?: string; at: Date;
}) {
  await db.query(`
    insert into admin_activity (run_id, actor_id, subject_id, kind, reason, at) values ($1,$2,$3,$4,$5,$6)
  `, [event.run ?? null, event.actor ?? null, event.subject ?? null, event.kind, event.reason ?? null, event.at]);
}
