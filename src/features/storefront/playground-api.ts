// Browser client for the customize HTTP API, used by the home-page Playground. It speaks only to /api/customize/*
// and shares no code with the customize module. The contract it relies on is recorded in
// docs/decisions/storefront.md ("Playground"); keep the two in step when the backend changes.
//
//   upload:  POST /api/customize/uploads/intent -> (private Blob direct upload | mock chunks) -> POST .../{id}/complete
//   preview: POST /api/customize/previews        { region, source: "upload", id }   -> { uploadId, preview }
//            GET  /api/customize/previews?region=&id=                                -> { uploadId, preview }
//            PATCH /api/customize/previews       { region, id }  (retry a failed preview)
//   preview.state: pending | ready | failed | uncertain | rejected; ready carries a private imageRoute.

import { acceptedTypes, uploadLimit } from "./playground-data";

// Polling starts at the customize page's 1.2 s rhythm and slows down, because a generated preview may take minutes.
export const pollTiming = { firstMs: 1200, maxMs: 5000, slowAfterMs: 20_000, giveUpAfterMs: 600_000 } as const;

const chunkSize = 4_000_000;
const previewEndpoint = "/api/customize/previews";
const uploadEndpoint = "/api/customize/uploads";
const json = { "Content-Type": "application/json" };

export type PreviewState = "pending" | "ready" | "failed" | "uncertain" | "rejected";
export type Preview = { id: string; state: PreviewState; attempts: number; imageRoute?: string };
export type FailureCode = "heic" | "format" | "size" | "limit" | "uploadError" | "dailyLimit" | "previewError" | "timeout";

export class PlaygroundError extends Error {
  constructor(readonly code: FailureCode) { super(code); }
}

function isHeic(file: File) {
  return /\.(heic|heif)$/i.test(file.name) || /image\/(heic|heif)/i.test(file.type);
}

// Cheap checks before any network call; the server repeats them.
export function checkFile(file: File): FailureCode | null {
  if (!file.size || file.size > uploadLimit) return "size";
  if (isHeic(file)) return null;
  return acceptedTypes.some((type) => type === file.type) ? null : "format";
}

function limit(parent: AbortSignal | undefined, ms: number) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, ms);
  parent?.addEventListener("abort", stop, { once: true });
  if (parent?.aborted) stop();
  return { signal: controller.signal, done() { clearTimeout(timer); parent?.removeEventListener("abort", stop); } };
}

async function request(url: string, init: RequestInit, ms: number, parent?: AbortSignal) {
  const guard = limit(parent, ms);
  try {
    return await fetch(url, { ...init, signal: guard.signal });
  } finally {
    guard.done();
  }
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Cancelled", "AbortError"));
    const timer = setTimeout(() => { signal?.removeEventListener("abort", abort); resolve(); }, ms);
    const abort = () => { clearTimeout(timer); reject(new DOMException("Cancelled", "AbortError")); };
    signal?.addEventListener("abort", abort, { once: true });
  });
}

async function convertHeic(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 4000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new PlaygroundError("heic");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!jpeg) throw new PlaygroundError("heic");
    return jpeg;
  } finally {
    bitmap.close();
  }
}

type Intent = { id: string; state: string; mode: "blob" | "mock"; pathname?: string; received: number[] };

function expectUpload(response: Response) {
  if (response.status === 429) throw new PlaygroundError("limit");
  if (!response.ok) throw new PlaygroundError(response.status === 422 ? "format" : "uploadError");
  return response;
}

async function sendImage(file: File, region: string, signal?: AbortSignal) {
  const early = checkFile(file);
  if (early) throw new PlaygroundError(early);
  const input: Blob = isHeic(file) ? await convertHeic(file).catch(() => { throw new PlaygroundError("heic"); }) : file;
  if (!input.size || input.size > uploadLimit) throw new PlaygroundError("size");
  if (!acceptedTypes.some((type) => type === input.type)) throw new PlaygroundError("format");
  const hash = await crypto.subtle.digest("SHA-256", await input.arrayBuffer());
  const digest = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const started = expectUpload(await request(uploadEndpoint + "/intent", {
    method: "POST", headers: json,
    body: JSON.stringify({ bytes: input.size, contentType: input.type, digest, region }),
  }, 20_000, signal));
  const intent: Intent = await started.json();
  if (intent.state === "ready") return intent.id;
  const path = uploadEndpoint + "/" + intent.id;
  const complete = () => request(path + "/complete", { method: "POST" }, 20_000, signal).then(expectUpload);
  if (intent.mode === "blob" && intent.pathname) {
    const { upload } = await import("@vercel/blob/client");
    const guard = limit(signal, 120_000);
    try {
      await upload(intent.pathname, input, {
        access: "private", contentType: input.type, handleUploadUrl: uploadEndpoint + "/token",
        clientPayload: intent.id, multipart: input.size > 5 * 1024 * 1024, abortSignal: guard.signal,
      });
    } catch {
      if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      // The upload may have reached Blob before its response reached the browser; completion reconciles it.
      await complete();
      return intent.id;
    } finally {
      guard.done();
    }
  } else if (intent.mode === "mock") {
    const pending = Array.from({ length: Math.ceil(input.size / chunkSize) }, (_, index) => index)
      .filter((index) => !intent.received.includes(index));
    const receipts = await Promise.all(pending.map(async (index) => {
      const offset = index * chunkSize;
      const response = expectUpload(await request(path + "/chunk?offset=" + offset, {
        method: "PUT", body: input.slice(offset, offset + chunkSize),
      }, 20_000, signal));
      return response.headers.get("X-Customize-Upload");
    }));
    if (receipts.includes("invalid")) throw new PlaygroundError("format");
    if (receipts.includes("ready")) return intent.id;
  } else {
    throw new PlaygroundError("uploadError");
  }
  await complete();
  return intent.id;
}

function isPreview(value: unknown): value is Preview {
  if (typeof value !== "object" || value === null) return false;
  const { id, state, attempts, imageRoute } = value as Record<string, unknown>;
  return typeof id === "string" && typeof attempts === "number" &&
    (state === "pending" || state === "ready" || state === "failed" || state === "uncertain" || state === "rejected") &&
    (imageRoute === undefined || typeof imageRoute === "string");
}

async function readPreview(response: Response): Promise<Preview> {
  const data: unknown = await response.json().catch(() => null);
  const preview = typeof data === "object" && data !== null ? (data as { preview?: unknown }).preview : undefined;
  if (!isPreview(preview)) throw new PlaygroundError("previewError");
  // The image route is the private snapshot path served by the backend; never trust anything else.
  if (preview.imageRoute !== undefined && !/^\/api\/customize\/previews\/[\w-]+$/.test(preview.imageRoute)) {
    throw new PlaygroundError("previewError");
  }
  return preview;
}

// Any non-abort failure becomes a PlaygroundError so the UI only deals with codes; aborts keep their identity.
async function guarded<T>(fallback: FailureCode, signal: AbortSignal | undefined, run: () => Promise<T>) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof PlaygroundError || signal?.aborted) throw error;
    throw new PlaygroundError(fallback);
  }
}

export function uploadImage(file: File, region: string, signal?: AbortSignal) {
  return guarded("uploadError", signal, () => sendImage(file, region, signal));
}

export function createPreview(region: string, uploadId: string, signal?: AbortSignal) {
  return guarded("previewError", signal, async () => {
    const response = await request(previewEndpoint, {
      method: "POST", headers: json, body: JSON.stringify({ region, source: "upload", id: uploadId }),
    }, 25_000, signal);
    if (response.status === 429) {
      const error: { code?: string } = await response.json().catch(() => ({}));
      if (error.code === "daily_limit") throw new PlaygroundError("dailyLimit");
    }
    if (!response.ok) throw new PlaygroundError("previewError");
    return readPreview(response);
  });
}

export function retryPreview(region: string, id: string, signal?: AbortSignal) {
  return guarded("previewError", signal, async () => {
    const response = await request(previewEndpoint, {
      method: "PATCH", headers: json, body: JSON.stringify({ region, id }),
    }, 25_000, signal);
    if (!response.ok) throw new PlaygroundError("previewError");
    return readPreview(response);
  });
}

type Waiting = { signal?: AbortSignal; onSlow?: () => void; sleep?: typeof sleep; now?: () => number };

// Polls until the preview leaves "pending". After pollTiming.slowAfterMs it tells the UI once (onSlow) and keeps
// waiting with a slower rhythm; after giveUpAfterMs it stops with "timeout" (the job itself is not cancelled).
export async function waitForPreview(region: string, id: string, options: Waiting = {}): Promise<Preview> {
  const { signal, onSlow, sleep: wait = sleep, now = Date.now } = options;
  const started = now();
  let delay: number = pollTiming.firstMs;
  let slow = false;
  let misses = 0;
  for (;;) {
    await wait(delay, signal);
    try {
      const response = await request(previewEndpoint + "?region=" + encodeURIComponent(region) + "&id=" + encodeURIComponent(id),
        { cache: "no-store" }, 15_000, signal);
      if (!response.ok) throw new PlaygroundError("previewError");
      const preview = await readPreview(response);
      if (preview.state !== "pending") return preview;
      misses = 0;
    } catch (error) {
      if (signal?.aborted) throw error;
      // A few dropped polls are normal on mobile networks; only a run of them is a failure.
      if (++misses >= 3) throw error instanceof PlaygroundError ? error : new PlaygroundError("previewError");
    }
    const elapsed = now() - started;
    if (elapsed >= pollTiming.giveUpAfterMs) throw new PlaygroundError("timeout");
    if (!slow && elapsed >= pollTiming.slowAfterMs) { slow = true; onSlow?.(); }
    delay = Math.min(pollTiming.maxMs, Math.round(delay * 1.3));
  }
}
