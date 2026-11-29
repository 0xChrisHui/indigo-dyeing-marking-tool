import "server-only";
import { randomUUID } from "node:crypto";
import { get } from "@vercel/blob";
import { trackExternalCall } from "./adapters/resolver";
import sharp from "sharp";
import { z } from "zod";
import { adminIdentity } from "./access";
import { blobStore } from "./blob";
import { withDatabase } from "./db/server";

export const visitorCookie = "indigo_sample_visitor";
export const uploadInput = z.object({
  key: z.uuid(),
  bytes: z.int().min(1).max(15 * 1024 * 1024),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
});
const actor = { kind: "system" } as const;
type Upload = {
  id: string; pathname: string; content_type: string; byte_size: number;
  status: "intent" | "ready" | "withdrawn"; expires_at: Date;
};

export async function uploadActor(visitor: string | undefined) {
  const identity = await adminIdentity();
  if (identity) return { kind: identity.role, id: identity.id };
  return { kind: "guest" as const, id: z.uuid().safeParse(visitor).data ?? randomUUID() };
}

export async function registerUpload(owner: string, input: z.infer<typeof uploadInput>, reconcile: boolean) {
  const path = "stage0/" + randomUUID();
  return withDatabase(actor, async (db) => {
    const params = [owner, input.key, path, input.contentType, input.bytes];
    await db.query(`
      insert into uploads (owner_key, request_key, pathname, content_type, byte_size, expires_at)
      values ($1, $2, $3, $4, $5, now() + interval '15 minutes')
      on conflict (owner_key, request_key) do nothing
    `, params);
    const result = await db.query<Upload>(`
      select id, pathname, content_type, byte_size, status, expires_at from uploads
      where owner_key = $1 and request_key = $2 and content_type = $3 and byte_size = $4
    `, [owner, input.key, input.contentType, input.bytes]);
    const intent = result.rows[0] ?? null;
    if (reconcile && intent?.status === "intent") {
      await db.query(`
        insert into tasks (task_type, idempotency_key, run_after)
        values ('foundation.upload', $1, now() + interval '2 minutes')
        on conflict (idempotency_key) do nothing
      `, ["upload:" + intent.id]);
    }
    return intent;
  });
}

type Reader = Awaited<ReturnType<typeof uploadActor>> | typeof actor;

export async function ownedUpload(id: string, identity: Reader) {
  return withDatabase(identity, async (db) => {
    const result = await db.query<Upload>(`
      select id, pathname, content_type, byte_size, status, expires_at from uploads
      where id = $1
    `, [id]);
    return result.rows[0] ?? null;
  });
}

export async function completeUpload(intent: Upload, token: string | undefined) {
  if (intent.status === "ready") return true;
  if (intent.status !== "intent" || intent.expires_at.getTime() <= Date.now()) return false;
  if (token) {
    const object = await trackExternalCall(() => get(intent.pathname, { access: "private", token }));
    if (object?.statusCode !== 200) return false;
    if (object.blob.size !== intent.byte_size || object.blob.contentType !== intent.content_type) {
      await object.stream.cancel();
      return false;
    }
    const bytes = await new Response(object.stream).arrayBuffer();
    const metadata = await sharp(Buffer.from(bytes), { limitInputPixels: 40_000_000 }).metadata().catch(() => null);
    if (!metadata || "image/" + metadata.format !== intent.content_type) return false;
  }
  return withDatabase(actor, async (db) => {
    await db.query(`
      with completed as (
        update uploads set status = 'ready' where id = $1 and status = 'intent' and expires_at > now() returning id
      )
      insert into tasks (task_type, idempotency_key)
      select 'foundation.upload', 'upload:' || id::text from completed
      on conflict (idempotency_key) do nothing
    `, [intent.id]);
    const result = await db.query<{ status: string }>("select status from uploads where id = $1", [intent.id]);
    return result.rows[0]?.status === "ready";
  });
}

export async function reconcileUpload(key: string) {
  const store = uploadStoreAvailable();
  if (!store) return;
  const id = z.uuid().safeParse(key.replace(/^upload:/, ""));
  if (!id.success) throw new Error("Missing upload intent ID.");
  const intent = await ownedUpload(id.data, actor);
  if (!intent || intent.status === "withdrawn") return;
  if (!await completeUpload(intent, store.token)) throw new Error("The example image still needs to be confirmed.");
}

export function uploadStoreAvailable() {
  return blobStore("uploads");
}
