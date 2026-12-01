import { parseIdentity } from "@/lib/acceptance/runs";
import { activeRun, cleanupInput, cleanupRun, controlsInput, fixtureAccess, runState, seedInput, seedRun, setControls } from "@/features/checkout/acceptance";
import { invalid, missing, privateJson, readJson, sameOrigin, sameSite } from "@/features/customize/http";

export async function POST(request: Request) {
  if (!fixtureAccess(request) || !sameSite(request)) return missing();
  const input = seedInput.safeParse(await readJson(request));
  if (!input.success || !sameOrigin(request, input.data.origin)) return invalid();
  const run = parseIdentity(input.data);
  if (!run) return invalid();
  const seeded = await seedRun(run, input.data, request);
  return seeded ? privateJson(seeded, 201) : missing();
}

export async function GET(request: Request) {
  if (!fixtureAccess(request)) return missing();
  const run = await activeRun(request);
  return run ? privateJson(await runState(run)) : missing();
}

export async function PATCH(request: Request) {
  if (!fixtureAccess(request) || !sameSite(request)) return missing();
  const run = await activeRun(request);
  if (!run) return missing();
  const input = controlsInput.safeParse(await readJson(request));
  if (!input.success) return invalid();
  await setControls(run, input.data);
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request) {
  if (!fixtureAccess(request) || !sameSite(request)) return missing();
  const input = cleanupInput.safeParse(await readJson(request));
  if (!input.success || !sameOrigin(request, input.data.origin)) return invalid();
  return await cleanupRun(input.data) ? new Response(null, { status: 204 }) : invalid();
}
