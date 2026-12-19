import { NextResponse } from "next/server";
import { z } from "zod";
import { fixtureNotFound } from "@/lib/acceptance/authorize";
import { identityFromHeaders, requireRun } from "@/lib/acceptance/runs";
import { issueMockSession, mockSessionCookie } from "@/lib/adapters/admin-auth/mock";
import { contactFixtureAllowed, contactSession, fixtureModule, issueContactSession } from "@/features/storefront/contact-fixture";

export async function POST(request: Request, { params }: { params: Promise<{ region: string }> }) {
  const secret = process.env.JOBS_SHARED_SECRET;
  if (!secret || !contactFixtureAllowed(request, (await params).region)) return fixtureNotFound();
  const run = await requireRun(fixtureModule, identityFromHeaders(request.headers));
  if (!run) return fixtureNotFound();
  const input = z.strictObject({ actor: z.enum(["admin", "guest"]) }).safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400 });

  const response = new NextResponse(null, { status: 204 });
  const options = { httpOnly: true, sameSite: "strict", secure: Boolean(process.env.VERCEL_ENV), maxAge: 1800 } as const;
  response.cookies.set(contactSession, issueContactSession(run, secret), { ...options, path: "/cn/contact" });
  response.cookies.set(mockSessionCookie, input.data.actor === "admin" ? issueMockSession("admin", secret) : "", {
    ...options, path: "/", maxAge: input.data.actor === "admin" ? options.maxAge : 0,
  });
  return response;
}
