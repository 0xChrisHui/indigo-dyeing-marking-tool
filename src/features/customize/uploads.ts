import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { get } from "@vercel/blob";
import { trackExternalCall } from "@/lib/adapters/resolver";
import { blobStore } from "@/lib/blob";
import { withDatabase } from "@/lib/db/server";
import type { z } from "zod";
import { workingImage } from "./filter";
import { chunkSize } from "./upload-config";
import { findUpload, imageHeaders, system, uploadRow, type Upload, type uploadIntent } from "./store";
import type { CustomizeSession } from "./session";

export const reconcileType = "customize.upload";
type UploadOwner = CustomizeSession & { owner: string };
// Four independent columns avoid rewriting earlier multi-megabyte chunks in PostgreSQL TOAST.
const chunkColumns = ["mock_chunk_0", "mock_chunk_1", "mock_chunk_2", "mock_chunk_3"] as const;
const clearChunks = chunkColumns.map((column) => column + " = null").join(", ");

export async function registerIntent(session: UploadOwner, input: z.infer<typeof uploadIntent>, blob: boolean) {
  const run = session.run?.runId ?? null;
  const pathname = (run ? "acceptance/" + run + "/" : "") + "customize/" + randomUUID();
  return withDatabase(system, async (db) => {
    // Serialize the same content for one owner, including refreshes and concurrent submissions.
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["customize-upload:" + session.owner + ":" + input.digest]);
    const args = [session.owner, input.digest, pathname, input.contentType, input.bytes];
    const existing = await db.query<{ status: string; expired: boolean }>(`
      select status, expires_at <= now() as expired from uploads
      where owner_key = $1 and request_key = $2 and content_type = $3 and byte_size = $4
    `, [session.owner, input.digest, input.contentType, input.bytes]);
    const prior = existing.rows[0];
    if (prior?.status === "withdrawn") return null;
    const result = await db.query<{ id: string; pathname: string; status: string; expires_at: Date }>(`
      insert into uploads (owner_key, request_key, pathname, content_type, byte_size, expires_at)
      values ($1, $2, $3, $4, $5, now() + interval '15 minutes')
      on conflict (owner_key, request_key) do update set
        expires_at = case when uploads.status = 'intent' and uploads.expires_at <= now() then excluded.expires_at else uploads.expires_at end
      where uploads.status <> 'withdrawn' and uploads.content_type = excluded.content_type and uploads.byte_size = excluded.byte_size
      returning id, pathname, status, expires_at
    `, args);
    const intent = result.rows[0];
    if (!intent) return null;
    await db.query(`
      insert into previews (owner_key, acceptance_run, region_key, upload_id) values ($1, $2, $3, $4)
      on conflict (upload_id) do nothing
    `, [session.owner, run, input.region, intent.id]);
    if (prior?.expired && prior.status === "intent") {
      await db.query("update previews set " + clearChunks + " where upload_id = $1", [intent.id]);
    }
    if (blob && intent.status === "intent") {
      await db.query(`
        insert into tasks (task_type, idempotency_key, run_after)
        values ($1, $2, $3) on conflict (idempotency_key) do nothing
      `, [reconcileType, "customize-upload:" + intent.id + ":" + intent.expires_at.getTime(), intent.expires_at]);
    }
    const staged = await db.query<{ received: boolean[] }>(
      "select array[" + chunkColumns.map((column) => column + " is not null").join(", ") +
      "] as received from previews where upload_id = $1", [intent.id],
    );
    const received = staged.rows[0]?.received.flatMap((present, index) => present ? [index] : []) ?? [];
    return {
      id: intent.id, state: intent.status, mode: blob ? "blob" : "mock",
      pathname: blob ? intent.pathname : undefined, received,
    };
  });
}

export async function acceptChunk(id: string, owner: string, offset: number, bytes: Buffer) {
  const column = chunkColumns[offset / chunkSize];
  if (!column) return null;
  const allReceived = chunkColumns.map((name, index) => "(u.byte_size <= " + index * chunkSize + " or p." + name + " is not null)").join(" and ");
  const stagedBytes = chunkColumns.map((name) => "coalesce(p." + name + ", ''::bytea)").join(" || ");
  return withDatabase(system, async (db) => {
    const { rows } = await db.query(`
      update previews p set ${column} = coalesce(p.${column}, $4::bytea)
      from uploads u where p.upload_id = u.id and u.id = $1 and p.owner_key = $2 and u.owner_key = $2
        and u.status = 'intent' and u.expires_at > now() and p.work_image is null
        and octet_length($4::bytea) = least($5::integer, u.byte_size - $3::integer)
        and (p.${column} is null or p.${column} = $4::bytea)
      returning u.*, case when ${allReceived} then encode(${stagedBytes}, 'base64') end as staged
    `, [id, owner, offset, bytes, chunkSize]);
    const row = rows[0];
    if (!row) return null;
    const complete = typeof row.staged === "string"
      ? { intent: uploadRow.parse(row), bytes: Buffer.from(row.staged, "base64") }
      : null;
    return { complete };
  });
}

async function readMockInput(intent: Upload) {
  return withDatabase(system, async (db) => {
    const { rows } = await db.query<Partial<Record<(typeof chunkColumns)[number], Buffer>>>(
      "select " + chunkColumns.join(", ") + " from previews where upload_id = $1 and owner_key = $2",
      [intent.id, intent.owner_key],
    );
    const chunks = chunkColumns.slice(0, Math.ceil(intent.byte_size / chunkSize)).map((column) => rows[0]?.[column]);
    return chunks.every((chunk) => Buffer.isBuffer(chunk)) ? Buffer.concat(chunks) : null;
  });
}

async function readBlobInput(intent: Upload) {
  const store = blobStore("uploads");
  if (!store) return null;
  const object = await trackExternalCall(() => get(intent.pathname, { ...store, useCache: false, abortSignal: AbortSignal.timeout(12_000) }));
  if (object?.statusCode !== 200) return null;
  if (object.blob.pathname !== intent.pathname || object.blob.size !== intent.byte_size ||
    object.blob.contentType !== intent.content_type || object.blob.uploadedAt > intent.expires_at) {
    await object.stream.cancel();
    return null;
  }
  return Buffer.from(await new Response(object.stream).arrayBuffer());
}

export async function completeIntent(intent: Upload, { blob, reconciliation, bytes }: { blob: boolean; reconciliation?: boolean; bytes?: Buffer }) {
  if (intent.status === "ready") return true;
  if (intent.status !== "intent" || (!reconciliation && intent.expires_at.getTime() <= Date.now())) return false;
  const input = bytes ?? (blob ? await readBlobInput(intent) : await readMockInput(intent));
  if (!input || input.length !== intent.byte_size || createHash("sha256").update(input).digest("hex") !== intent.request_key) return false;
  const work = await workingImage(input, intent.content_type).catch(() => null);
  if (!work) return false;
  return withDatabase(system, async (db) => {
    const { rows } = await db.query<{ status: string; pathname: string }>(
      "select status, pathname from uploads where id = $1 and owner_key = $2 for update", [intent.id, intent.owner_key]);
    const current = rows[0];
    if (!current || current.status === "withdrawn" || current.pathname !== intent.pathname) return false;
    if (current.status === "ready") return true;
    await db.query("update uploads set status = 'ready' where id = $1", [intent.id]);
    await db.query("update previews set work_image = $2, " + clearChunks + " where upload_id = $1", [intent.id, work]);
    return true;
  });
}

export async function reconcile(key: string) {
  const id = key.split(":")[1];
  if (!id) throw new Error("Upload job is missing its intent ID.");
  const intent = await findUpload(id);
  if (!intent || intent.status !== "intent") return;
  if (process.env.TARGET_KIND !== "manual-test" || !await completeIntent(intent, { blob: true, reconciliation: true })) {
    throw new Error("Upload confirmation is unavailable.");
  }
}

export async function uploadMedia(intent: Upload) {
  if (intent.status !== "ready") return null;
  const store = blobStore("uploads");
  if (store && !intent.pathname.startsWith("acceptance/")) {
    const object = await trackExternalCall(() => get(intent.pathname, { ...store, useCache: false, abortSignal: AbortSignal.timeout(12_000) }));
    if (object?.statusCode !== 200) return null;
    const current = await findUpload(intent.id, intent.owner_key);
    if (current?.status !== "ready") {
      await object.stream.cancel();
      return null;
    }
    return new Response(object.stream, { headers: { ...imageHeaders, "Content-Type": intent.content_type } });
  }
  const bytes = await withDatabase(system, async (db) => {
    const { rows } = await db.query<{ work_image: Buffer }>(`
      select p.work_image from previews p join uploads u on p.upload_id = u.id
      where u.id = $1 and u.owner_key = $2 and u.status = 'ready'
    `, [intent.id, intent.owner_key]);
    return rows[0]?.work_image;
  });
  return bytes ? new Response(new Uint8Array(bytes), { headers: { ...imageHeaders, "Content-Type": "image/jpeg" } }) : null;
}
