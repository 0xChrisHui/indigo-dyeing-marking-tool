import { z } from "zod";
import { fixtureNotFound } from "@/lib/acceptance/authorize";
import { identityFromHeaders, parseIdentity, registerRun, requireRun } from "@/lib/acceptance/runs";
import { cleanupContactFixture, contactFixtureDatabase, contactFixtureSnapshot } from "@/features/storefront/contact-data";
import { contactFixtureAllowed, fixtureModule } from "@/features/storefront/contact-fixture";
import { messageLimit } from "@/features/storefront/contact-input";
import { matchesRequestOrigin } from "@/features/storefront/request-origin";

type Context = { params: Promise<{ region: string }> };
const namespace = z.object({
  runId: z.string(), owner: z.string(), expiresAt: z.iso.datetime(), origin: z.string(),
});
const seed = namespace.strict().extend({
  clock: z.literal("2026-01-05T00:00:00.000Z"),
  input: z.strictObject({ contactLimit: z.literal(messageLimit).optional() }),
});
const cleanup = namespace.strict().extend({ expiredOnly: z.boolean() });

export async function POST(request: Request, { params }: Context) {
  if (!contactFixtureAllowed(request, (await params).region)) return fixtureNotFound();
  const input = seed.safeParse(await request.json().catch(() => null));
  const identity = input.success ? parseIdentity(input.data) : undefined;
  if (!input.success || !identity || !matchesRequestOrigin(request, input.data.origin)) return new Response(null, { status: 400 });
  const expiresAt = new Date(input.data.expiresAt);
  if (expiresAt.getTime() <= Date.now() || expiresAt.getTime() > Date.now() + 2 * 60 * 60_000) {
    return new Response(null, { status: 400 });
  }
  await registerRun(fixtureModule, identity, expiresAt);
  return Response.json({ ids: {}, resources: { database: await contactFixtureDatabase(), blob: "mock-storefront" } }, { status: 201 });
}

export async function GET(request: Request, { params }: Context) {
  if (!contactFixtureAllowed(request, (await params).region)) return fixtureNotFound();
  const run = await requireRun(fixtureModule, identityFromHeaders(request.headers));
  if (!run) return fixtureNotFound();
  return Response.json(await contactFixtureSnapshot(run), { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: Request, { params }: Context) {
  if (!contactFixtureAllowed(request, (await params).region)) return fixtureNotFound();
  const run = await requireRun(fixtureModule, identityFromHeaders(request.headers));
  if (!run) return fixtureNotFound();
  const input = z.strictObject({}).safeParse(await request.json().catch(() => null));
  return new Response(null, { status: input.success ? 204 : 400 });
}

export async function DELETE(request: Request, { params }: Context) {
  if (!contactFixtureAllowed(request, (await params).region)) return fixtureNotFound();
  const input = cleanup.safeParse(await request.json().catch(() => null));
  const identity = input.success ? parseIdentity(input.data) : undefined;
  if (!input.success || !identity || !matchesRequestOrigin(request, input.data.origin)) return new Response(null, { status: 400 });
  await cleanupContactFixture(identity, input.data.expiredOnly);
  return new Response(null, { status: 204 });
}
