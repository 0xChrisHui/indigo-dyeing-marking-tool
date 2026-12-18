import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { withDatabase } from "@/lib/db/server";
import type { Staff } from "./access";
import { activity, system } from "./model";
import { hash, mint } from "./sessions";

export const invitationPath = "/auth/semi/invite";
export const invitationRole = z.enum(["admin", "maker"]);

const invitationRow = z.object({
  id: z.uuid(),
  role: invitationRole,
  expiresAt: z.date(),
  status: z.enum(["Active", "Used", "Revoked", "Expired"]),
});
export type Invitation = Omit<z.infer<typeof invitationRow>, "expiresAt"> & { expiresAt: string };

export class InvitationUnavailable extends Error {
  constructor() { super("This invitation is unavailable or the Semi account is already linked."); }
}

const active = "revoked_at is null and redeemed_at is null and expires_at > coalesce($2::timestamptz, clock_timestamp())";

async function setScope(db: PoolClient, run: string | null) {
  await db.query("select set_config('indigo.semi_invite_scope', $1, true)", [run ?? ""]);
}

function manage<T>(staff: Staff, operation: (db: PoolClient, run: string | null, time: Date | null) => Promise<T>) {
  const run = staff.fixture?.run_id ?? null;
  return withDatabase({ kind: staff.role, id: staff.id }, async (db) => {
    await setScope(db, run);
    return operation(db, run, staff.fixture?.clock ?? null);
  });
}

function invitation(row: unknown): Invitation {
  const parsed = invitationRow.parse(row);
  return { ...parsed, expiresAt: parsed.expiresAt.toISOString() };
}

export function listInvitations(staff: Staff) {
  return manage(staff, async (db, run, time) => {
    const { rows } = await db.query(`
      select id, invited_access as role, expires_at as "expiresAt",
        case when revoked_at is not null then 'Revoked' when redeemed_at is not null then 'Used'
          when expires_at <= coalesce($2::timestamptz, clock_timestamp()) then 'Expired' else 'Active' end as status
      from semi_invitations where run_id is not distinct from $1
      order by created_at desc, id
    `, [run, time]);
    return rows.map(invitation);
  });
}

export function createInvitation(staff: Staff, role: z.infer<typeof invitationRole>, origin: string) {
  return manage(staff, async (db, run, time) => {
    const token = mint();
    const { rows } = await db.query(`
      insert into semi_invitations (token_hash, created_by, invited_access, run_id, created_at, expires_at)
      select $1, $2, $3, $4, issued, issued + interval '48 hours'
      from (select coalesce($5::timestamptz, clock_timestamp()) as issued) as times
      returning id, invited_access as role, expires_at as "expiresAt", 'Active' as status
    `, [hash(token), staff.id, role, run, time]);
    const created = invitation(rows[0]);
    await activity(db, { run: run ?? undefined, actor: staff.id, subject: created.id, kind: "semi_invite_created", at: time ?? new Date() });
    const link = new URL(invitationPath, origin);
    link.hash = new URLSearchParams({ token }).toString();
    return { invitation: created, link: link.href };
  });
}

export function revokeInvitation(staff: Staff, id: string) {
  return manage(staff, async (db, run, time) => {
    const result = await db.query(`
      update semi_invitations set revoked_at = coalesce($2::timestamptz, clock_timestamp())
      where id = $1 and ${active} and run_id is not distinct from $3
    `, [id, time, run]);
    if (!result.rowCount) return false;
    await activity(db, { run: run ?? undefined, actor: staff.id, subject: id, kind: "semi_invite_revoked", at: time ?? new Date() });
    return true;
  });
}

export function findInvitation(token: string, run: string | null, time: Date | null) {
  return withDatabase(system, async (db) => {
    await setScope(db, run);
    const { rows } = await db.query(`
      select id from semi_invitations where token_hash = $1 and ${active} and run_id is not distinct from $3
    `, [hash(token), time, run]);
    if (!rows[0]) throw new InvitationUnavailable();
    return z.uuid().parse(rows[0].id);
  });
}

export async function redeemInvitation(db: PoolClient, id: string, proof: {
  run: string;
  time: Date;
} | {
  provider: string;
  subject: string;
}) {
  const run = "run" in proof ? proof.run : null;
  const time = "time" in proof ? proof.time : null;
  await setScope(db, run);
  await db.query("select set_config('indigo.semi_invite_id', $1, true)", [id]);
  const { rows } = await db.query(`
    update semi_invitations set redeemed_at = coalesce($2::timestamptz, transaction_timestamp())
    where id = $1 and ${active} and run_id is not distinct from $3
    returning invited_access
  `, [id, time, run]);
  if (!rows[0]) throw new InvitationUnavailable();
  const role = invitationRole.parse(rows[0].invited_access);
  if ("provider" in proof) {
    await db.query("insert into profiles (id, access_kind) values ($1, $2)", [id, role]);
    const result = await db.query(`
      insert into profile_identities (profile_id, auth_provider, auth_subject) values ($1, $2, $3)
      on conflict do nothing
    `, [id, proof.provider, proof.subject]);
    if (!result.rowCount) throw new InvitationUnavailable();
  }
  await activity(db, { run: run ?? undefined, actor: id, subject: id, kind: "semi_invite_redeemed", at: time ?? new Date() });
  return { id, role };
}
