import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { testTarget } from "@/lib/access";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { parseIdentity, requireRun, type RunIdentity } from "@/lib/acceptance/runs";

export const sessionCookie = "indigo_customize";
export const fixtureActors = z.enum(["admin", "maker-a", "maker-b", "buyer-a", "buyer-b", "guest"]);
const payload = z.object({
  visitor: z.uuid(),
  expires: z.int(),
  run: z.object({ runId: z.string(), owner: z.string() }).optional(),
  actor: fixtureActors.optional(),
});
type Payload = z.infer<typeof payload>;
export type CustomizeSession = { owner?: string; run?: RunIdentity };

export function available() {
  return testTarget() && Boolean(process.env.DATABASE_URL && process.env.JOBS_SHARED_SECRET);
}

export function cookieOptions(maxAge: number) {
  return { path: "/", httpOnly: true, secure: Boolean(process.env.VERCEL_ENV), sameSite: "strict" as const, maxAge };
}

function mac(packed: string) {
  const secret = process.env.JOBS_SHARED_SECRET;
  if (!secret) throw new Error("Configure customize session signing.");
  return createHmac("sha256", secret).update("customize.session:" + packed).digest();
}

function sign(data: Payload) {
  const packed = Buffer.from(JSON.stringify(data)).toString("base64url");
  return packed + "." + mac(packed).toString("base64url");
}

export function fixtureSession(run: RunIdentity, actor: z.infer<typeof fixtureActors>) {
  return sign({ run, actor, visitor: randomUUID(), expires: Date.now() + 60 * 60_000 });
}

function decode(token: string | undefined) {
  if (!token || token.length > 1200) return undefined;
  const [packed, signature, extra] = token.split(".");
  if (!packed || !signature || extra) return undefined;
  const expected = mac(packed);
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined;
  try {
    const data = payload.parse(JSON.parse(Buffer.from(packed, "base64url").toString()));
    return data.expires > Date.now() ? data : undefined;
  } catch {
    return undefined;
  }
}

function ownerFor(data: Payload) {
  if (!data.run) return data.visitor;
  if (data.actor === "buyer-a") return data.run.owner;
  if (data.actor === "buyer-b") return data.run.owner + ":buyer-b";
  return undefined;
}

export async function currentSession(request: Request): Promise<CustomizeSession> {
  const jar = await cookies();
  const data = decode(jar.get(sessionCookie)?.value);
  if (!data) return {};
  if (!data.run) return { owner: ownerFor(data) };
  if (!authorizeFixture(request, "customize")) return {};
  const run = await requireRun("customize", parseIdentity(data.run));
  return run ? { run, owner: ownerFor(data) } : {};
}

export async function mutationSession(request: Request) {
  const existing = await currentSession(request);
  if (existing.owner || existing.run) return existing;
  const visitor = randomUUID();
  const maxAge = 30 * 24 * 60 * 60;
  (await cookies()).set(sessionCookie, sign({ visitor, expires: Date.now() + maxAge * 1000 }), cookieOptions(maxAge));
  return { owner: visitor };
}
