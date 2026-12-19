import "server-only";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import type { AdminIdentity } from "@/lib/adapters/admin-auth";
import { deriveRun } from "@/lib/acceptance/derive";
import { findFixture, type Fixture } from "./model";
import { cookie, localSession } from "./sessions";

export type Staff = AdminIdentity & { fixture?: Fixture };
export const staffActor = (staff: Staff) => ({ kind: "admin" as const, id: staff.id });

export async function staffAccess(request?: Request): Promise<Staff | null> {
  const raw = (await cookies()).get(cookie)?.value;
  const local = await localSession(raw, request);
  if (local) {
    if (!local.actor_id || !local.access_kind) return null;
    const fixture = local.run_id ? await findFixture(local.run_id) : null;
    if (local.run_id && !fixture) return null;
    return { id: local.actor_id, role: local.access_kind, fixture: fixture ?? undefined };
  }
  return null;
}

export async function requireStaff() {
  const staff = await staffAccess();
  if (!staff) notFound();
  return staff;
}

export function orderRun(fixture?: Fixture) {
  return fixture ? deriveRun({ runId: fixture.run_id, owner: fixture.owner_key }, "checkout").runId : null;
}

export function denied() {
  return new Response(null, { status: 403, headers: { "Cache-Control": "private, no-store" } });
}
