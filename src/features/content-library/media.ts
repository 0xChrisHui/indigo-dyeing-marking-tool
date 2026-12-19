import "server-only";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { get } from "@vercel/blob";
import { handleUpload } from "@vercel/blob/client";
import sharp from "sharp";
import { z } from "zod";
import { trackExternalCall } from "@/lib/adapters/resolver";
import { blobStore } from "@/lib/blob";
import { withDatabase } from "@/lib/db/server";
import { rateLimit } from "@/lib/limits";
import { uploadInput } from "@/lib/uploads";
import { fixtureImage } from "./model";
import { notFoundResponse, lockRun, system, uploadOwner, type LibraryScope } from "./scope";
import type { SampleRow } from "./samples";

const store = () => blobStore("samples-private");
const uploadRow = z.object({
  id: z.uuid(), pathname: z.string(), status: z.enum(["intent", "ready", "withdrawn"]),
  content_type: uploadInput.shape.contentType, byte_size: uploadInput.shape.bytes, expires_at: z.date(),
});
const uploadColumns = "id, pathname, content_type, byte_size, status, expires_at";
const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export function registerSampleUpload(scope: LibraryScope, input: z.infer<typeof uploadInput>) {
  const blob = store();
  const owner = uploadOwner(scope);
  return withDatabase(system, async (db) => {
    if (!await lockRun(db, scope.run)) return null;
    const prefix = scope.run ? "acceptance/" + scope.run.runId : "content-library";
    await db.query(`
      insert into uploads (owner_key, request_key, pathname, content_type, byte_size, expires_at)
      values ($1, $2, $3, $4, $5, now() + interval '15 minutes') on conflict (owner_key, request_key) do nothing
    `, [owner, input.key, prefix + "/" + randomUUID(), input.contentType, input.bytes]);
    const result = await db.query(`
      select ${uploadColumns} from uploads where owner_key = $1 and request_key = $2 and content_type = $3 and byte_size = $4
    `, [owner, input.key, input.contentType, input.bytes]);
    const intent = uploadRow.optional().parse(result.rows[0]);
    return intent ? { id: intent.id, pathname: intent.pathname, mode: blob ? "blob" : "mock", status: intent.status } : null;
  });
}

async function ownedIntent(scope: LibraryScope, id: string) {
  return withDatabase(system, async (db) => {
    const result = await db.query(`select ${uploadColumns} from uploads where id = $1 and owner_key = $2`, [id, uploadOwner(scope)]);
    return uploadRow.optional().parse(result.rows[0]);
  });
}

export async function uploadToken(request: Request, scope: LibraryScope) {
  const blob = store();
  if (!blob || !await rateLimit("library-upload-token", uploadOwner(scope), 6)) return notFoundResponse();
  const body = z.object({
    type: z.literal("blob.generate-client-token"),
    payload: z.object({ pathname: z.string(), clientPayload: z.uuid(), multipart: z.boolean(), callbackUrl: z.string().optional() }),
  }).safeParse(await request.json().catch(() => null));
  if (!body.success) return new Response(null, { status: 400 });
  const intent = await ownedIntent(scope, body.data.payload.clientPayload);
  if (!intent || intent.pathname !== body.data.payload.pathname ||
      intent.status !== "intent" || intent.expires_at.getTime() <= Date.now()) return notFoundResponse();
  const response = await handleUpload({
    request, body: body.data, token: blob.token,
    async onBeforeGenerateToken() {
      return {
        allowedContentTypes: [intent.content_type], maximumSizeInBytes: intent.byte_size,
        allowOverwrite: false, addRandomSuffix: false, validUntil: intent.expires_at.getTime(),
      };
    },
  });
  return Response.json(response, { headers: privateHeaders });
}

export async function finishSampleUpload(scope: LibraryScope, id: string) {
  const intent = await ownedIntent(scope, id);
  if (!intent || intent.status === "withdrawn") return false;
  if (intent.status === "ready") return true;
  if (intent.expires_at.getTime() <= Date.now()) return false;
  const blob = store();
  if (blob) {
    if (!await rateLimit("library-upload-complete", uploadOwner(scope), 8)) return false;
    const object = await trackExternalCall(() => get(intent.pathname, { ...blob, abortSignal: AbortSignal.timeout(10_000) }));
    if (object?.statusCode !== 200) return false;
    if (object.blob.size !== intent.byte_size || object.blob.contentType !== intent.content_type) {
      await object.stream.cancel();
      return false;
    }
    const bytes = await new Response(object.stream).arrayBuffer();
    const metadata = await sharp(Buffer.from(bytes), { limitInputPixels: 40_000_000 }).metadata().catch(() => null);
    if (!metadata || "image/" + metadata.format !== intent.content_type) return false;
  }
  return withDatabase(system, async (db) => {
    if (!await lockRun(db, scope.run)) return false;
    await db.query(`update uploads set status = 'ready' where id = $1 and owner_key = $2 and status = 'intent' and expires_at > now()`,
      [id, uploadOwner(scope)]);
    const result = await db.query("select 1 from uploads where id = $1 and owner_key = $2 and status = 'ready'", [id, uploadOwner(scope)]);
    return result.rowCount === 1;
  });
}

export async function serveSampleImage(sample: SampleRow, requestSubject: string) {
  if (sample.status === "withdrawn") return notFoundResponse();
  if (sample.image_route === fixtureImage) return serveFixtureImage();
  const id = sample.image_route.startsWith("/library-upload/") && z.uuid().safeParse(sample.image_route.slice("/library-upload/".length));
  if (!id || !id.success) return notFoundResponse();
  const synthetic = sample.sample_id.startsWith("e2e-") ? sample.sample_id.split("--")[0] : undefined;
  const prefix = synthetic ? "acceptance/" + synthetic + "/" : "content-library/";
  const intent = await withDatabase(system, async (db) => {
    const result = await db.query(`
      select ${uploadColumns} from uploads where id = $1 and status = 'ready' and starts_with(pathname, $2)
    `, [id.data, prefix]);
    return uploadRow.optional().parse(result.rows[0]);
  });
  if (!intent) return notFoundResponse();
  if (sample.source === "upload_mock") return serveFixtureImage();
  const blob = store();
  if (!blob || sample.source !== "upload") return notFoundResponse();
  if (!await rateLimit("library-image-read", requestSubject, 30)) return new Response(null, { status: 429, headers: privateHeaders });
  const object = await trackExternalCall(() => get(intent.pathname, { ...blob, abortSignal: AbortSignal.timeout(10_000) }));
  if (object?.statusCode !== 200) return notFoundResponse();
  return new Response(object.stream, { headers: { ...privateHeaders, "Content-Type": intent.content_type } });
}

export async function serveFixtureImage() {
  const bytes = await readFile(join(process.cwd(), "public/fixtures/content-library/rings-sample.jpg"));
  return new Response(new Uint8Array(bytes), { headers: { ...privateHeaders, "Content-Type": "image/jpeg" } });
}
