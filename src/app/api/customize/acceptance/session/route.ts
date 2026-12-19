import { cookies } from "next/headers";
import { z } from "zod";
import { mockSessionCookie, issueMockSession } from "@/lib/adapters/admin-auth/mock";
import { activeRun, fixtureAccess } from "@/features/customize/acceptance";
import { invalid, missing, readJson } from "@/features/customize/http";
import { cookieOptions, fixtureActors, fixtureSession, sessionCookie } from "@/features/customize/session";

export async function POST(request: Request) {
  if (!fixtureAccess(request)) return missing();
  const run = await activeRun(request);
  if (!run) return missing();
  const input = z.strictObject({ actor: fixtureActors }).safeParse(await readJson(request));
  if (!input.success) return invalid();
  const { actor } = input.data;
  const jar = await cookies();
  jar.set(sessionCookie, fixtureSession(run, actor), cookieOptions(3600));
  const secret = process.env.JOBS_SHARED_SECRET;
  if (actor === "admin" && secret) {
    jar.set(mockSessionCookie, issueMockSession("admin", secret), cookieOptions(1800));
  } else {
    jar.set(mockSessionCookie, "", cookieOptions(0));
  }
  return new Response(null, { status: 204 });
}
