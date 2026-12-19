import { z } from "zod";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { identityFromHeaders, parseIdentity, registerRun, requireRun } from "@/lib/acceptance/runs";
import { cleanupLibrary, controlLibrary, fixtureControls, fixtureInput, librarySnapshot, seedLibrary } from "@/features/content-library/fixtures";
import { fixedClock, fixtureModule, notFoundResponse, sameOrigin } from "@/features/content-library/scope";

const identityInput = z.strictObject({
  runId: z.string(), owner: z.string(), expiresAt: z.iso.datetime(), origin: z.string(),
});
const seed = identityInput.extend({ clock: z.literal(fixedClock), input: fixtureInput });
const cleanup = identityInput.extend({ expiredOnly: z.boolean() });
const invalid = () => new Response(null, { status: 400 });
const done = () => new Response(null, { status: 204 });

export async function POST(request: Request) {
  if (!authorizeFixture(request, fixtureModule)) return notFoundResponse();
  const input = seed.safeParse(await request.json().catch(() => null));
  if (!input.success || !sameOrigin(request, input.data.origin)) return invalid();
  const run = parseIdentity(input.data);
  const expiresAt = new Date(input.data.expiresAt);
  const now = Date.now();
  if (!run || expiresAt.getTime() <= now || expiresAt.getTime() > now + 2 * 60 * 60_000) return invalid();
  await registerRun(fixtureModule, run, expiresAt);
  const fixture = await seedLibrary(run, input.data.input);
  return Response.json(fixture, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  if (!authorizeFixture(request, fixtureModule)) return notFoundResponse();
  const run = await requireRun(fixtureModule, identityFromHeaders(request.headers));
  if (!run) return notFoundResponse();
  const snapshot = await librarySnapshot(run);
  return snapshot ? Response.json(snapshot, { headers: { "Cache-Control": "private, no-store" } }) : notFoundResponse();
}

export async function PATCH(request: Request) {
  if (!authorizeFixture(request, fixtureModule)) return notFoundResponse();
  const run = await requireRun(fixtureModule, identityFromHeaders(request.headers));
  if (!run) return notFoundResponse();
  const input = fixtureControls.safeParse(await request.json().catch(() => null));
  if (!input.success) return invalid();
  const now = new Date(input.data.clock ?? fixedClock);
  const minute = (now.getTime() - Date.parse(fixedClock)) / 60_000;
  if (!Number.isInteger(minute) || minute < 0 || minute > 24 * 60) return invalid();
  return await controlLibrary(run, input.data, now) ? done() : notFoundResponse();
}

export async function DELETE(request: Request) {
  if (!authorizeFixture(request, fixtureModule)) return notFoundResponse();
  const input = cleanup.safeParse(await request.json().catch(() => null));
  if (!input.success || !sameOrigin(request, input.data.origin)) return invalid();
  const run = parseIdentity(input.data);
  if (!run) return invalid();
  await cleanupLibrary(run, new Date(input.data.expiresAt), input.data.expiredOnly);
  return done();
}
