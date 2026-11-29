import "server-only";
import { withDatabase } from "../db/server";

const system = { kind: "system" } as const;
const uuid = "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}";
const syntheticRun = new RegExp("^e2e-" + uuid + "$");
const syntheticOwner = new RegExp("^fixture-" + uuid + "$");
const maxLifetimeMs = 2 * 60 * 60_000;

export type RunIdentity = Readonly<{ runId: string; owner: string }>;
type RunRow = { owner: string; module: string; expires_at: Date };

export function parseIdentity(input: { runId?: unknown; owner?: unknown }): RunIdentity | undefined {
  const { runId, owner } = input;
  if (typeof runId !== "string" || typeof owner !== "string" || !syntheticRun.test(runId) || !syntheticOwner.test(owner)) return undefined;
  return { runId, owner };
}

export function identityFromHeaders(headers: Headers): RunIdentity | undefined {
  return parseIdentity({ runId: headers.get("x-acceptance-run"), owner: headers.get("x-acceptance-owner") });
}

// Registers a run for a module, or confirms an identical earlier registration. A run id that is
// already registered for another owner or module is rejected.
export async function registerRun(module: string, identity: RunIdentity, expiresAt: Date, now: Date = new Date()): Promise<void> {
  if (!Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() <= now.getTime() || expiresAt.getTime() > now.getTime() + maxLifetimeMs) {
    throw new Error("Register a run that expires within two hours.");
  }
  await withDatabase(system, async (db) => {
    await db.query(
      "insert into acceptance_runs (run_id, owner, module, expires_at) values ($1, $2, $3, $4) on conflict (run_id) do nothing",
      [identity.runId, identity.owner, module, expiresAt],
    );
    const { rows } = await db.query<RunRow>("select owner, module, expires_at from acceptance_runs where run_id = $1", [identity.runId]);
    if (rows[0]?.owner !== identity.owner || rows[0].module !== module) throw new Error("This run id belongs to another owner or module.");
  });
}

// The caller must present the registered run, owner and module, and the run must not have expired.
export async function requireRun(module: string, identity: RunIdentity | undefined, now: Date = new Date()): Promise<RunIdentity | undefined> {
  if (!identity) return undefined;
  const row = await withDatabase(system, async (db) => {
    const { rows } = await db.query<RunRow>("select owner, module, expires_at from acceptance_runs where run_id = $1", [identity.runId]);
    return rows[0];
  });
  return row && row.owner === identity.owner && row.module === module && new Date(row.expires_at).getTime() > now.getTime() ? identity : undefined;
}

// Removes what the foundation owns for one run: queued tasks and their notices, uploads owned by the
// synthetic owner, and finally the registration. Modules delete their own rows first. Safe to repeat.
// DELETE exists only in a disposable per-deployment schema, so a shared schema fails loudly here.
export async function purgeRun(identity: RunIdentity): Promise<void> {
  await withDatabase(system, async (db) => {
    await db.query("delete from notifications_outbox where task_id in (select id from tasks where acceptance_run = $1)", [identity.runId]);
    await db.query("delete from tasks where acceptance_run = $1", [identity.runId]);
    await db.query("delete from uploads where owner_key = $1", [identity.owner]);
    await db.query("delete from acceptance_runs where run_id = $1 and owner = $2", [identity.runId, identity.owner]);
  });
}
