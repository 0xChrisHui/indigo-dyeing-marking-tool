import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { identityFromHeaders, requireRun } from "@/lib/acceptance/runs";
import { issueMockSession, mockSessionCookie } from "@/lib/adapters/admin-auth/mock";
import { fixtureModule, issueLibrarySession, notFoundResponse, sessionCookie } from "@/features/content-library/scope";

export async function POST(request: Request) {
  const secret = process.env.JOBS_SHARED_SECRET;
  if (!secret || !authorizeFixture(request, fixtureModule)) return notFoundResponse();
  const run = await requireRun(fixtureModule, identityFromHeaders(request.headers));
  if (!run) return notFoundResponse();
  const input = z.strictObject({ actor: z.enum(["admin", "maker-a", "maker-b", "buyer-a", "buyer-b", "guest"]) })
    .safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400 });
  const role = input.data.actor === "admin" ? "admin" : input.data.actor.startsWith("maker-") ? "maker" : undefined;
  const response = new NextResponse(null, { status: 204 });
  const options = { path: "/", httpOnly: true, secure: Boolean(process.env.VERCEL_ENV), sameSite: "strict", maxAge: 1800 } as const;
  response.cookies.set(sessionCookie, issueLibrarySession(run, secret), options);
  response.cookies.set(mockSessionCookie, role ? issueMockSession(role, secret) : "", { ...options, maxAge: role ? options.maxAge : 0 });
  return response;
}
