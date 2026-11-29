import { parseIdentity } from "@/lib/acceptance/runs";
import { activeRun, cleanupInput, cleanupRun, controlInput, fixtureAccess, runState, seedInput, seedRun, setControls } from "@/features/customize/acceptance";
import { invalid, missing, privateJson, readJson, sameOrigin } from "@/features/customize/http";
import { runPreviewJobs } from "@/features/customize/previews";

export async function POST(request: Request) {
  if (!fixtureAccess(request)) return missing();
  const input = seedInput.safeParse(await readJson(request));
  if (!input.success || !sameOrigin(request, input.data.origin)) return invalid();
  const identity = parseIdentity(input.data);
  if (!identity) return invalid();
  return privateJson(await seedRun(identity, input.data), 201);
}

export async function GET(request: Request) {
  if (!fixtureAccess(request)) return missing();
  const run = await activeRun(request);
  return run ? privateJson(await runState(run)) : missing();
}

export async function PATCH(request: Request) {
  if (!fixtureAccess(request)) return missing();
  const run = await activeRun(request);
  if (!run) return missing();
  const input = controlInput.safeParse(await readJson(request));
  if (!input.success) return invalid();
  await setControls(run, input.data);
  if (input.data.runJobs !== undefined) await runPreviewJobs({ run });
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request) {
  if (!fixtureAccess(request)) return missing();
  const input = cleanupInput.safeParse(await readJson(request));
  if (!input.success || !sameOrigin(request, input.data.origin)) return invalid();
  return await cleanupRun(input.data) ? new Response(null, { status: 204 }) : invalid();
}
