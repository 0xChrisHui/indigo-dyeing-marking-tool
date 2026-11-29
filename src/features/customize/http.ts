import "server-only";
import { rateLimit } from "@/lib/limits";
import { clientIp, trustedRelay } from "@/lib/routing";

export const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
export const invalid = () => new Response(null, { status: 400 });
export const limited = () => new Response(null, { status: 429 });
export const privateJson = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export function sameOrigin(request: Request, origin: string) {
  try {
    const expected = new URL(origin);
    const internal = new URL(request.url);
    const protocol = process.env.VERCEL_ENV ? "https:" : internal.protocol;
    return expected.origin === origin && expected.protocol === protocol &&
      (expected.host === request.headers.get("host") || expected.host === internal.host);
  } catch {
    return false;
  }
}

export function sameSite(request: Request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site" || site === "same-site") return false;
  if (!origin || sameOrigin(request, origin)) return true;
  // The configured relay uses a different Host when it proxies a same-origin browser request.
  return site === "same-origin" && trustedRelay(request.headers, process.env.EDGE_PROXY_SECRET);
}

export function allow(request: Request, action: string, max: number, scope?: string) {
  const subject = clientIp(request.headers) + (scope ? ":" + scope : "");
  return rateLimit("customize-" + action, subject, max);
}

export async function readBytes(request: Request, maximum: number) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const buffers: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(buffers, length);
      length += value.byteLength;
      if (length > maximum) {
        await reader.cancel();
        return null;
      }
      buffers.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export async function readJson(request: Request, maximum = 4096): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return null;
  try {
    const bytes = await readBytes(request, maximum);
    return bytes ? JSON.parse(bytes.toString()) : null;
  } catch {
    return null;
  }
}
