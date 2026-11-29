import { createHmac } from "node:crypto";
import { z } from "zod";
import { matchesSecret, testTarget } from "@/lib/access";
import { withDatabase } from "@/lib/db/server";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";

const event = z.object({ id: z.string().regex(/^sample-[\w-]{1,72}$/), type: z.literal("sample.received"), fail: z.boolean().optional() });

export async function POST(request: Request) {
  const key = process.env.SAMPLE_WEBHOOK_SECRET;
  if (!testTarget() || !key || !process.env.DATABASE_URL) return new Response(null, { status: 404 });
  if (Number(request.headers.get("content-length")) > 4096) return new Response(null, { status: 413 });
  const payload = await request.text();
  if (Buffer.byteLength(payload) > 4096) return new Response(null, { status: 413 });
  if (!await rateLimit("sample-webhook", clientIp(request.headers), 20)) return new Response(null, { status: 429 });
  const expected = createHmac("sha256", key).update(payload).digest("hex");
  if (!matchesSecret(request.headers.get("x-sample-signature"), expected)) {
    const record = await withDatabase({ kind: "system" }, async (db) => {
      const result = await db.query<{ id: string }>("insert into audit_log (event_kind) values ('webhook_signature_invalid') returning id");
      return result.rows[0]?.id;
    });
    return Response.json({ record }, { status: 401 });
  }
  const parsed = event.safeParse(parseJson(payload));
  if (!parsed.success) return new Response(null, { status: 400 });
  const body = parsed.data;
  const duplicate = await withDatabase({ kind: "system" }, async (db) => {
    const result = await db.query(`
      with received as (
        insert into tasks (task_type, idempotency_key, status, attempts, last_error)
        values ('foundation.webhook', $1, $2, $3, $4) on conflict (idempotency_key) do nothing returning id
      )
      insert into audit_log (event_kind, subject_id)
      select 'sample_webhook', id::text from received
    `, ["webhook:" + body.id, body.fail ? "failed" : "pending", body.fail ? 1 : 0, body.fail ? "fixture_failure" : null]);
    return result.rowCount === 0;
  });
  return Response.json({ duplicate }, { status: body.fail ? 422 : 200 });
}

function parseJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return null; }
}
