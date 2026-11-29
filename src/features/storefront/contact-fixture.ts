import "server-only";
import { createHmac } from "node:crypto";
import type { NextRequest } from "next/server";
import { matchesSecret } from "@/lib/access";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { parseIdentity, requireRun, type RunIdentity } from "@/lib/acceptance/runs";

export const fixtureModule = "storefront";
export const contactSession = "indigo_storefront_acceptance";

export function contactFixtureAllowed(request: Request, region: string) {
  return region === "cn" && Boolean(authorizeFixture(request, fixtureModule));
}

function sessionMac(value: string, secret: string) {
  return createHmac("sha256", secret).update("storefront-acceptance:" + value).digest("base64url");
}

export function issueContactSession(run: RunIdentity, secret: string) {
  const value = run.runId + "." + run.owner;
  return value + "." + sessionMac(value, secret);
}

export async function readContactSession(request: NextRequest, secret: string) {
  const value = request.cookies.get(contactSession)?.value;
  if (!value || !contactFixtureAllowed(request, "cn")) return undefined;
  const [runId, owner, mac, extra] = value.split(".");
  const identity = parseIdentity({ runId, owner });
  if (!identity || extra !== undefined || !matchesSecret(mac ?? null, sessionMac(identity.runId + "." + identity.owner, secret))) {
    return undefined;
  }
  return requireRun(fixtureModule, identity);
}
