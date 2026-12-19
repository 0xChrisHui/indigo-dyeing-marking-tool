import { parseIdentity } from "@/lib/acceptance/runs";
import { invalid, missing, privateJson, readJson, sameOrigin, sameSite } from "@/features/customize/http";
import { activeRun, cleanupInput, cleanupRun, controlsInput, fixtureAccess, seedInput, seedRun, setControls, snapshot } from "@/features/admin/acceptance";

export async function POST(request: Request) {
  if (!fixtureAccess(request) || !sameSite(request)) return missing();
  const data = seedInput.safeParse(await readJson(request)).data;
  const run = data && parseIdentity(data);
  if (!data || !run || !sameOrigin(request, data.origin)) return invalid();
  try {
    const result = await seedRun(request, run, data);
    return result ? privateJson(result, 201) : missing();
  }
  catch { return new Response(null, { status: 500 }); }
}

export async function GET(request: Request) {
  if (!fixtureAccess(request)) return missing();
  const run = await activeRun(request);
  const result = run && await snapshot(run);
  return result ? privateJson(result) : missing();
}

export async function PATCH(request: Request) {
  if (!fixtureAccess(request) || !sameSite(request)) return missing();
  const run = await activeRun(request);
  if (!run) return missing();
  const input = controlsInput.safeParse(await readJson(request)).data;
  if (!input) return invalid();
  await setControls(run, input);
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request) {
  if (!fixtureAccess(request) || !sameSite(request)) return missing();
  const data = cleanupInput.safeParse(await readJson(request)).data;
  if (!data || !sameOrigin(request, data.origin)) return invalid();
  return await cleanupRun(request, data) ? new Response(null, { status: 204 }) : invalid();
}
