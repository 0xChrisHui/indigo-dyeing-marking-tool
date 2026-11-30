import "server-only";
import { createHash } from "node:crypto";
import { zipStored } from "@/lib/zip";
import sharp from "sharp";
import { sampleMedia } from "@/features/content-library/samples";
import { serveSampleImage } from "@/features/content-library/media";
import { samplePrefix } from "@/features/content-library/scope";
import type { DraftScope } from "./scope";

export async function draftImage(scope: DraftScope, sampleId: string, subject: string) {
  const sample = await sampleMedia(sampleId, samplePrefix(scope.run));
  if (!sample) return new Response(null, { status: 404 });
  return serveSampleImage(sample, subject);
}

const maxPackBytes = 4 * 1024 * 1024;

export async function draftPack(image: Response, caption: string) {
  if (!image.ok) return undefined;
  const bytes = Buffer.from(await image.arrayBuffer());
  const jpeg = await sharp(bytes, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(1920, 1920, { fit: "inside", withoutEnlargement: true })
    .jpeg()
    .toBuffer();
  const archive = zipStored([
    { name: "image.jpg", bytes: jpeg },
    { name: "caption.txt", bytes: Buffer.from(caption + "\n") },
  ]);
  return archive.byteLength <= maxPackBytes ? archive : undefined;
}

export function packDownload(archive: Uint8Array<ArrayBuffer>, request: Request, headers: HeadersInit) {
  const responseHeaders = new Headers(headers);
  const etag = '"' + createHash("sha256").update(archive).digest("hex") + '"';
  responseHeaders.set("ETag", etag);
  responseHeaders.set("Accept-Ranges", "bytes");
  const ifRange = request.headers.get("if-range");
  const range = ifRange && ifRange !== etag ? null : /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  const size = archive.byteLength;
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
    if (start > end) {
      responseHeaders.set("Content-Range", "bytes */" + size);
      return new Response(null, { status: 416, headers: responseHeaders });
    }
    responseHeaders.set("Content-Range", `bytes ${start}-${end}/${size}`);
    responseHeaders.set("Content-Length", String(end - start + 1));
    return new Response(archive.subarray(start, end + 1), { status: 206, headers: responseHeaders });
  }
  responseHeaders.set("Content-Length", String(size));
  return new Response(archive, { headers: responseHeaders });
}
