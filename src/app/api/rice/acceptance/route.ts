import { parseIdentity } from "@/lib/acceptance/runs";
import { activeRun, cleanup, cleanupInput, controls, controlInput, fixtureAccess, seed, seedInput, state } from "@/features/rice-points/acceptance";
import { invalid, missing, privateJson, readJson, sameOrigin, sameSite } from "@/features/customize/http";

export async function POST(request: Request) {
  if (!fixtureAccess(request) || !sameSite(request)) return missing();
  const data = seedInput.safeParse(await readJson(request));
  if (!data.success || !sameOrigin(request, data.data.origin)) return invalid();
  const run = parseIdentity(data.data);
  return run ? privateJson(await seed(run, data.data), 201) : invalid();
}

export async function GET(request: Request) {
  if (!fixtureAccess(request)) return missing();
  const run = await activeRun(request);
  return run ? privateJson(await state(run)) : missing();
}

export async function PATCH(request: Request) {
  if (!fixtureAccess(request) || !sameSite(request)) return missing();
  const run = await activeRun(request);
  if (!run) return missing();
  const data = controlInput.safeParse(await readJson(request));
  if (!data.success) return invalid();
  await controls(run, data.data);
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request) {
  if (!fixtureAccess(request) || !sameSite(request)) return missing();
  const data = cleanupInput.safeParse(await readJson(request));
  if (!data.success || !sameOrigin(request, data.data.origin)) return invalid();
  return await cleanup(data.data) ? new Response(null, { status: 204 }) : invalid();
}
