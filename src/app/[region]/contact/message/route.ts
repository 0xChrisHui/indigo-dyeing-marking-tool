import { contactInput, contactLimits } from "@/features/storefront/contact-input";
import { recordContact } from "@/features/storefront/contact";

const cacheHeaders = { "Cache-Control": "no-store" };

function reject(status: number, code: string, headers?: Record<string, string>) {
  return Response.json({ code }, { status, headers: { ...cacheHeaders, ...headers } });
}

export async function POST(request: Request, { params }: { params: Promise<{ region: string }> }) {
  if ((await params).region !== "cn") return new Response(null, { status: 404 });
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json" || !request.body) {
    return reject(400, "invalid_message");
  }
  if (Number(request.headers.get("content-length")) > contactLimits.bytes) return reject(413, "invalid_message");

  const body = new Uint8Array(contactLimits.bytes);
  const reader = request.body.getReader();
  let offset = 0;
  let candidate: unknown;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (offset + chunk.value.byteLength > body.byteLength) {
        await reader.cancel().catch(() => undefined);
        return reject(413, "invalid_message");
      }
      body.set(chunk.value, offset);
      offset += chunk.value.byteLength;
    }
    candidate = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body.subarray(0, offset)));
  } catch {
    return reject(400, "invalid_message");
  } finally {
    reader.releaseLock();
  }

  const parsed = contactInput.safeParse(candidate);
  if (!parsed.success) return reject(400, "invalid_message");
  try {
    const id = await recordContact(parsed.data, request.headers);
    if (!id) return reject(429, "contact_rate_limited", { "Retry-After": "60" });
    return Response.json({ id }, { status: 201, headers: cacheHeaders });
  } catch {
    return reject(503, "contact_unavailable");
  }
}
