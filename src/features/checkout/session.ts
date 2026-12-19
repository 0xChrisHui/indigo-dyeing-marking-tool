import "server-only";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { parseIdentity, requireRun, type RunIdentity } from "@/lib/acceptance/runs";
import { currentSession as customizeSession, cookieOptions } from "@/features/customize/session";
import { signPayload, verifyPayload } from "./signing";

export const fixtureActors = z.enum(["admin", "maker-a", "maker-b", "buyer-a", "buyer-b", "guest"]);
const session = z.object({ runId: z.string(), owner: z.string(), actor: fixtureActors, expiration: z.int() });
const sessionCookie = "indigo_checkout";
const scope = "checkout.fixture";
export type CheckoutSession = { owner?: string; run?: RunIdentity; actor?: z.infer<typeof fixtureActors>; synthetic?: boolean };

export function fixtureBuyerOwner(run: RunIdentity, buyer: "buyer-a" | "buyer-b") {
  return buyer === "buyer-a" ? run.owner : run.owner + ":buyer-b";
}

export function available() {
  return process.env.VERCEL_ENV !== "production" &&
    ["test", "manual-test"].includes(process.env.TARGET_KIND ?? "") &&
    Boolean(process.env.DATABASE_URL && process.env.JOBS_SHARED_SECRET);
}

export async function currentSession(request?: Request): Promise<CheckoutSession> {
  if (!available()) return {};
  const jar = await cookies();
  const incoming = request ?? new Request("http://localhost", { headers: await headers() });
  const fixture = session.safeParse(verifyPayload(scope, jar.get(sessionCookie)?.value));
  if (fixture.success && fixture.data.expiration > Date.now() && authorizeFixture(incoming, "checkout")) {
    const run = await requireRun("checkout", parseIdentity(fixture.data));
    if (run) {
      const actor = fixture.data.actor;
      const owner = actor === "buyer-a" || actor === "buyer-b" ? fixtureBuyerOwner(run, actor) : undefined;
      return { run, actor, owner, synthetic: true };
    }
  }
  const customizer = await customizeSession(incoming);
  return { owner: customizer.owner, synthetic: Boolean(customizer.run) };
}

export async function setFixtureSession(run: RunIdentity, actor: z.infer<typeof fixtureActors>) {
  const age = 3600;
  (await cookies()).set(sessionCookie, signPayload(scope, { ...run, actor, expiration: Date.now() + age * 1000 }), cookieOptions(age));
}

export async function grantOrderAccess(id: string) {
  const age = 24 * 60 * 60;
  const grant = signPayload("checkout.order", { id, expiration: Date.now() + age * 1000 });
  (await cookies()).set("indigo_order_" + id, grant, cookieOptions(age));
}

export async function hasOrderAccess(id: string) {
  const token = (await cookies()).get("indigo_order_" + id)?.value;
  const grant = z.object({ id: z.uuid(), expiration: z.int() }).safeParse(verifyPayload("checkout.order", token));
  return grant.success && grant.data.id === id && grant.data.expiration > Date.now();
}
