import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { testTarget } from "@/lib/access";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";
import { registerUpload, uploadInput, uploadActor, uploadStoreAvailable, visitorCookie } from "@/lib/uploads";

export async function POST(request: Request) {
  if (!testTarget() || !process.env.DATABASE_URL) return new Response(null, { status: 404 });
  const input = uploadInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400 });
  const blob = uploadStoreAvailable();
  if (!await rateLimit("upload-intent", clientIp(request.headers), 6)) return new Response(null, { status: 429 });
  const identity = await uploadActor((await cookies()).get(visitorCookie)?.value);
  const intent = await registerUpload(identity.id, input.data, Boolean(blob));
  if (!intent) return new Response(null, { status: 409 });
  const response = NextResponse.json({ id: intent.id, pathname: intent.pathname, mode: blob ? "blob" : "mock", state: intent.status });
  if (identity.kind === "guest") {
    response.cookies.set(visitorCookie, identity.id, { path: "/", httpOnly: true, sameSite: "strict", secure: Boolean(process.env.VERCEL_ENV) });
  }
  return response;
}
