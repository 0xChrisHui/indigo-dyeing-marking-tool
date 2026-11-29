import { cookies } from "next/headers";
import { handleUpload } from "@vercel/blob/client";
import { z } from "zod";
import { testTarget } from "@/lib/access";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";
import { ownedUpload, uploadActor, uploadStoreAvailable, visitorCookie } from "@/lib/uploads";

const tokenRequest = z.object({
  type: z.literal("blob.generate-client-token"),
  payload: z.object({ pathname: z.string(), clientPayload: z.uuid(), multipart: z.boolean(), callbackUrl: z.string().optional() }),
});

export async function POST(request: Request) {
  if (!testTarget() || !process.env.DATABASE_URL) return new Response(null, { status: 404 });
  const store = uploadStoreAvailable();
  if (!store) return new Response(null, { status: 404 });
  const expected = tokenRequest.safeParse(await request.json().catch(() => null));
  if (!expected.success) return new Response(null, { status: 400 });
  if (!await rateLimit("upload-token", clientIp(request.headers), 6)) return new Response(null, { status: 429 });
  const identity = await uploadActor((await cookies()).get(visitorCookie)?.value);
  const intent = await ownedUpload(expected.data.payload.clientPayload, identity);
  if (!intent || intent.status !== "intent" || intent.pathname !== expected.data.payload.pathname || intent.expires_at.getTime() <= Date.now()) {
    return new Response(null, { status: 404 });
  }
  const response = await handleUpload({
    request, body: expected.data, token: store.token,
    async onBeforeGenerateToken() {
      return {
        allowedContentTypes: [intent.content_type], maximumSizeInBytes: intent.byte_size, allowOverwrite: false,
        addRandomSuffix: false, validUntil: intent.expires_at.getTime(),
      };
    },
  });
  return Response.json(response, { headers: { "Cache-Control": "no-store" } });
}
