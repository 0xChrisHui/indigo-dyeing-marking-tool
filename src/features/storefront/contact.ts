import "server-only";
import { randomUUID } from "node:crypto";
import { withDatabase } from "@/lib/db/server";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";
import type { ContactInput } from "./contact-input";

const messagesPerMinute = 2;

export async function recordContact(input: ContactInput, headers: Headers) {
  if (!await rateLimit("storefront-contact", clientIp(headers), messagesPerMinute)) return null;

  const id = randomUUID();
  await withDatabase({ kind: "system" }, async (db) => {
    await db.query("insert into contact_messages (id, email, body) values ($1, $2, $3)", [id, input.email, input.message]);
    await db.query(
      "insert into audit_log (event_kind, subject_id) values ($1, $2)",
      ["contact_message_received", id],
    );
  });
  return id;
}
