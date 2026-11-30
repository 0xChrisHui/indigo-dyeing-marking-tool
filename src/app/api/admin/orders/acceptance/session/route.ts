import { z } from "zod";
import { invalid, missing, readJson, sameSite } from "@/features/customize/http";
import { activeRun, actors, fixtureAccess, signIn } from "@/features/admin/acceptance";

export async function POST(request: Request) {
  if (!fixtureAccess(request) || !sameSite(request)) return missing();
  const run = await activeRun(request);
  if (!run) return missing();
  const input = z.strictObject({ actor: actors }).safeParse(await readJson(request)).data;
  if (!input) return invalid();
  return await signIn(request, run, input.actor) ? new Response(null, { status: 204 }) : missing();
}
