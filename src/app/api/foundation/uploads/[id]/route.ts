import { cookies } from "next/headers";
import { get } from "@vercel/blob";
import { trackExternalCall } from "@/lib/adapters/resolver";
import { z } from "zod";
import { testTarget } from "@/lib/access";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";
import { ownedUpload, uploadActor, uploadStoreAvailable, visitorCookie } from "@/lib/uploads";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!testTarget() || !process.env.DATABASE_URL) return new Response(null, { status: 404 });
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return new Response(null, { status: 404 });
  const identity = await uploadActor((await cookies()).get(visitorCookie)?.value);
  const intent = await ownedUpload(id.data, identity);
  if (intent?.status !== "ready") return new Response(null, { status: 404 });
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const store = uploadStoreAvailable();
  if (!store) return new Response(JSON.stringify({ id: intent.id, state: intent.status }), { headers: { ...headers, "Content-Type": "application/json" } });
  if (!await rateLimit("upload-read", clientIp(request.headers), 15)) return new Response(null, { status: 429 });
  const object = await trackExternalCall(() => get(intent.pathname, store));
  if (object?.statusCode !== 200) return new Response(null, { status: 404 });
  return new Response(object.stream, { headers: { ...headers, "Content-Type": intent.content_type } });
}
