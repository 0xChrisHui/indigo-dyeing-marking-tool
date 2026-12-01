import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { z } from "zod";
import { withDatabase } from "@/lib/db/server";
import type { RunIdentity } from "@/lib/acceptance/runs";
import { messageLimit, type ContactInput } from "./contact-input";

const system = { kind: "system" } as const;
const fixtureAudit = "storefront.contact.acceptance";
const contactAudit = "storefront.contact.received";
const messageId = z.uuid();
const snapshot = z.array(z.object({ id: messageId, body: z.string() }));

export async function saveContact(input: ContactInput, clientIp: string, secret: string, run?: RunIdentity) {
  const hash = createHmac("sha256", secret).update(JSON.stringify(["storefront-contact", run?.runId, clientIp])).digest("hex");
  return withDatabase(system, async (db) => {
    if (run) {
      // Hold the run open through the write, and recheck it after any concurrent cleanup.
      await db.query("select pg_advisory_xact_lock_shared(hashtextextended($1, 0))", [run.runId]);
      const registered = await db.query(`
        select 1 from acceptance_runs where run_id = $1 and owner = $2
          and module = 'storefront' and expires_at > statement_timestamp()
      `, [run.runId, run.owner]);
      if (registered.rowCount !== 1) return null;
    }
    // Serialize the count and write for the same sender across server instances.
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [hash]);
    const id = randomUUID();
    const inserted = await db.query(`
      insert into contact_messages (id, email, body, sender_hash, acceptance_run, created_at)
      select $1, $2, $3, $4, $5, statement_timestamp()
      where (select count(*) from contact_messages
        where sender_hash = $4 and created_at > statement_timestamp() - interval '1 minute') < $6
    `, [id, input.email, input.message, hash, run?.runId ?? null, messageLimit]);
    if (inserted.rowCount === 0) return false;
    await db.query("insert into audit_log (event_kind, subject_id) values ($1, $2)", [run ? fixtureAudit : contactAudit, id]);
    return true;
  });
}

export function contactFixtureSnapshot(run: RunIdentity) {
  return withDatabase(system, async (db) => {
    const result = await db.query(
      "select id, body from contact_messages where acceptance_run = $1 order by created_at, id",
      [run.runId],
    );
    return { messages: snapshot.parse(result.rows) };
  });
}

export function contactFixtureDatabase() {
  return withDatabase(system, async (db) => {
    const result = await db.query("select current_schema() as resource");
    return z.object({ resource: z.string() }).parse(result.rows[0]).resource;
  });
}

export async function cleanupContactFixture(run: RunIdentity, expiredOnly: boolean) {
  await withDatabase(system, async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [run.runId]);
    const result = await db.query(`
      select run_id from acceptance_runs where run_id = $1 and owner = $2
        and module = 'storefront' and (not $3 or expires_at <= now())
    `, [run.runId, run.owner, expiredOnly]);
    if (result.rowCount !== 1) return;
    await db.query(`
      with removed as (delete from contact_messages where acceptance_run = $2 returning id)
      delete from audit_log where event_kind = $1 and subject_id in (select id::text from removed)
    `, [fixtureAudit, run.runId]);
    await db.query("delete from acceptance_runs where run_id = $1 and owner = $2 and module = 'storefront'", [run.runId, run.owner]);
  });
}
