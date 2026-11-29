import { acceptedTypes, chunkSize, uploadLimit } from "./upload-config";

export type UploadError = "heic" | "format" | "size" | "limit" | "uploadError";

export class ImageUploadError extends Error {
  constructor(public readonly code: UploadError) { super(code); }
}

async function convertHeic(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 4000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new ImageUploadError("heic");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!jpeg) throw new ImageUploadError("heic");
    return jpeg;
  } finally {
    bitmap.close();
  }
}

type Intent = { id: string; state: string; mode: "blob" | "mock"; pathname?: string; received: number[] };

async function expectUpload(response: Response) {
  if (response.status === 429) throw new ImageUploadError("limit");
  if (!response.ok) throw new ImageUploadError(response.status === 422 ? "format" : "uploadError");
  return response;
}

export async function sendImage(file: File, region: string) {
  if (!file.size || file.size > uploadLimit) throw new ImageUploadError("size");
  const isHeic = /\.(heic|heif)$/i.test(file.name) || /image\/(heic|heif)/i.test(file.type);
  const input = isHeic ? await convertHeic(file).catch(() => { throw new ImageUploadError("heic"); }) : file;
  if (!input.size || input.size > uploadLimit) throw new ImageUploadError("size");
  if (!acceptedTypes.some((type) => type === input.type)) throw new ImageUploadError("format");
  const hash = await crypto.subtle.digest("SHA-256", await input.arrayBuffer());
  const digest = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const started = await expectUpload(await fetch("/api/customize/uploads/intent", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bytes: input.size, contentType: input.type, digest, region }),
    signal: AbortSignal.timeout(20_000),
  }));
  const intent: Intent = await started.json();
  if (intent.state === "ready") return intent.id;
  const path = "/api/customize/uploads/" + intent.id;
  if (intent.mode === "blob" && intent.pathname) {
    const { upload } = await import("@vercel/blob/client");
    try {
      await upload(intent.pathname, input, {
        access: "private", contentType: input.type, handleUploadUrl: "/api/customize/uploads/token",
        clientPayload: intent.id, multipart: input.size > 5 * 1024 * 1024, abortSignal: AbortSignal.timeout(120_000),
      });
    } catch {
      // The previous upload may have reached Blob before its response reached the browser.
      await expectUpload(await fetch(path + "/complete", { method: "POST", signal: AbortSignal.timeout(20_000) }));
      return intent.id;
    }
  } else if (intent.mode === "mock") {
    const pending = Array.from({ length: Math.ceil(input.size / chunkSize) }, (_, index) => index)
      .filter((index) => !intent.received.includes(index));
    const receipts = await Promise.all(pending.map(async (index) => {
      const offset = index * chunkSize;
      const response = await expectUpload(await fetch(path + "/chunk?offset=" + offset, {
        method: "PUT", body: input.slice(offset, offset + chunkSize), signal: AbortSignal.timeout(20_000),
      }));
      return response.headers.get("X-Customize-Upload");
    }));
    if (receipts.includes("invalid")) throw new ImageUploadError("format");
    if (receipts.includes("ready")) return intent.id;
  } else {
    throw new ImageUploadError("uploadError");
  }
  await expectUpload(await fetch(path + "/complete", { method: "POST", signal: AbortSignal.timeout(20_000) }));
  return intent.id;
}
