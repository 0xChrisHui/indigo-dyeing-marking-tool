import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeJobs } from "@/lib/access";
import { issueMockSession, mockSessionCookie } from "@/lib/adapters/admin-auth/mock";

export async function POST(request: Request) {
  const secret = process.env.JOBS_SHARED_SECRET;
  if (!secret || !authorizeJobs(request)) return new Response(null, { status: 404 });
  const role = z.enum(["admin", "maker"]).safeParse(await request.json().catch(() => null));
  if (!role.success) return new Response(null, { status: 400 });
  const response = new NextResponse(null, { status: 204 });
  response.cookies.set(mockSessionCookie, issueMockSession(role.data, secret), {
    httpOnly: true, sameSite: "strict", secure: Boolean(process.env.VERCEL_ENV), path: "/", maxAge: 1800,
  });
  return response;
}
