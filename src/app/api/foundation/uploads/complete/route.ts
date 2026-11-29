import { cookies } from "next/headers";
import { z } from "zod";
import { testTarget } from "@/lib/access";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";
import { completeUpload, ownedUpload, uploadActor, uploadStoreAvailable, visitorCookie } from "@/lib/uploads";

export async function POST(request: Request) {
  if (!testTarget() || !process.env.DATABASE_URL) return new Response(null, { status: 404 });
  const id = z.uuid().safeParse(await request.json().catch(() => null));
  if (!id.success) return new Response(null, { status: 400 });
  if (!await rateLimit("upload-complete", clientIp(request.headers), 8)) return new Response(null, { status: 429 });
  const identity = await uploadActor((await cookies()).get(visitorCookie)?.value);
  const intent = await ownedUpload(id.data, identity);
  if (!intent) return new Response(null, { status: 404 });
  const accepted = await completeUpload(intent, uploadStoreAvailable()?.token);
  return new Response(null, { status: accepted ? 204 : 422 });
}
