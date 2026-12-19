import "server-only";
import { z } from "zod";
import { withDatabase } from "@/lib/db/server";
import { orderRun, staffActor, type Staff } from "./access";
import { activity, day, system } from "./model";

const lead = z.object({ id: z.uuid(), name: z.string(), detail: z.string(), deleted_at: z.date().nullable() });
const media = z.object({ uploadId: z.uuid(), requestedAt: z.date().nullable() });

export async function leadsFor(staff: Staff, deleted: boolean | null = null) {
  return withDatabase(staff.fixture ? staffActor(staff) : system, async (db) => {
    const { rows } = await db.query(`
      with visible as (
        select id, name, detail, deleted_at, created_at from leads where run_id is not distinct from $1::text
        union all
        select c.id, c.email, c.body, null, c.created_at from contact_messages c
        where $1::text is null and c.acceptance_run is null
          and not exists (select 1 from leads l where l.id = c.id and l.run_id is null)
      )
      select id, name, detail, deleted_at from visible
      where ($2::boolean is null or (deleted_at is not null) = $2)
      order by created_at desc, id
    `, [staff.fixture?.run_id ?? null, deleted]);
    return lead.array().parse(rows);
  });
}

export async function updateLead(staff: Staff, id: string, operation: "delete" | "restore") {
  if (!z.uuid().safeParse(id).success) return false;
  const now = staff.fixture?.clock ?? new Date();
  const remove = operation === "delete";
  return withDatabase(staff.fixture ? staffActor(staff) : system, async (db) => {
    if (!staff.fixture && remove) {
      await db.query(`
        insert into leads (id, name, detail, created_at)
        select id, email, body, created_at from contact_messages where id = $1 and acceptance_run is null
        on conflict (id) do nothing
      `, [id]);
    }
    const applied = await db.query(`
      update leads set deleted_at = $3 where id = $1 and run_id is not distinct from $2::text
      and (($4::boolean and deleted_at is null) or (not $4::boolean and deleted_at > $5))
    `, [id, staff.fixture?.run_id ?? null, remove ? now : null, remove, new Date(now.getTime() - 30 * day)]);
    if (!applied.rowCount) return false;
    await activity(db, { run: staff.fixture?.run_id, actor: staff.id, subject: id,
      kind: remove ? "lead_deleted" : "lead_restored", at: now });
    return true;
  });
}

const linkedUpload = `
  exists (select 1 from previews p join orders o on o.preview_id = p.id
    where p.upload_id = u.id and p.owner_key = u.owner_key and o.acceptance_run is not distinct from $1::text)
`;

export async function withdrawalsFor(staff: Staff) {
  // The existing customize policy permits system to check buyer-owned previews.
  return withDatabase(system, async (db) => {
    const { rows } = await db.query(`
      select u.id as "uploadId", w.requested_at as "requestedAt" from uploads u
      left join takedown_requests w on w.upload_id = u.id
      where ${linkedUpload} and (u.status = 'ready' or w.upload_id is not null)
      order by u.id limit 100
    `, [orderRun(staff.fixture)]);
    return media.array().parse(rows);
  });
}

export async function withdraw(staff: Staff, id: string) {
  if (!z.uuid().safeParse(id).success) return false;
  return withDatabase(system, async (db) => {
    const allowed = await db.query(`
      select id from uploads u where u.id = $2 and ${linkedUpload} and status in ('ready','withdrawn') for update
    `, [orderRun(staff.fixture), id]);
    if (!allowed.rowCount) return false;
    const now = staff.fixture?.clock ?? new Date();
    await db.query("update uploads set status = 'withdrawn' where id = $1 and status = 'ready'", [id]);
    const requested = await db.query(`
      insert into takedown_requests (upload_id, run_id, actor_id, requested_at) values ($1,$2,$3,$4)
      on conflict (upload_id) do nothing returning upload_id
    `, [id, staff.fixture?.run_id ?? null, staff.id, now]);
    if (requested.rowCount) await activity(db, { run: staff.fixture?.run_id, actor: staff.id,
      subject: id, kind: "pending_deletion_confirmation", at: now });
    return true;
  });
}
