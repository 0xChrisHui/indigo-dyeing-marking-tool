import { activeRun, fixtureAccess, sessionInput, signIn } from "@/features/rice-points/acceptance";
import { invalid, missing, readJson, sameSite } from "@/features/customize/http";

export async function POST(request: Request) {
  if (!fixtureAccess(request) || !sameSite(request)) return missing();
  const run = await activeRun(request);
  if (!run) return missing();
  const data = sessionInput.safeParse(await readJson(request));
  if (!data.success) return invalid();
  await signIn(run, data.data.actor);
  return new Response(null, { status: 204 });
}
