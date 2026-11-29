import { cookies } from "next/headers";
import { z } from "zod";
import { issueMockSession, mockSessionCookie } from "@/lib/adapters/admin-auth/mock";
import { activeRun, fixtureAccess } from "@/features/checkout/acceptance";
import { invalid, missing, readJson, sameSite } from "@/features/customize/http";
import { cookieOptions } from "@/features/customize/session";
import { fixtureActors, setFixtureSession } from "@/features/checkout/session";

export async function POST(request: Request) {
  const secret = process.env.JOBS_SHARED_SECRET;
  if (!secret || !fixtureAccess(request) || !sameSite(request)) return missing();
  const run = await activeRun(request);
  if (!run) return missing();
  const input = z.strictObject({ actor: fixtureActors }).safeParse(await readJson(request));
  if (!input.success) return invalid();
  const { actor } = input.data;
  await setFixtureSession(run, actor);
  const jar = await cookies();
  if (actor === "admin" || actor === "maker-a" || actor === "maker-b") {
    jar.set(mockSessionCookie, issueMockSession(actor === "admin" ? "admin" : "maker", secret), cookieOptions(1800));
  } else {
    jar.set(mockSessionCookie, "", cookieOptions(0));
  }
  return new Response(null, { status: 204 });
}
