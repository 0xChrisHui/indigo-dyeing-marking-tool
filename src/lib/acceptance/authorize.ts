import "server-only";
import { acceptanceCookie, verifyToken, type AcceptanceClaims } from "./token";

type Env = Readonly<Record<string, string | undefined>>;

function cookieValue(header: string | null, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return undefined;
}

// Fails closed: anything other than an automatic test target with a valid, unexpired token that names this module
// and this exact deployment revision is treated as if the endpoint did not exist. On Vercel the endpoints exist only
// when the disposable schema mode is on, so a fixture write can never land in the shared reference schema.
export function authorizeFixture(request: Request, module: string, env: Env = process.env, nowMs = Date.now()): AcceptanceClaims | undefined {
  if (env.VERCEL_ENV === "production" || env.TARGET_KIND !== "test") return undefined;
  if (env.VERCEL_ENV && (env.VERCEL_ENV !== "preview" || env.ACCEPTANCE_SCHEMA_MODE !== "disposable")) return undefined;
  const claims = verifyToken(env.ACCEPTANCE_VERIFY_KEY, cookieValue(request.headers.get("cookie"), acceptanceCookie), nowMs);
  if (!claims) return undefined;
  if (claims.modules !== "*" && !claims.modules.includes(module)) return undefined;
  // On Vercel the token is bound to the revision this deployment was built from. Local runs have no revision.
  if (env.VERCEL_ENV && claims.sha !== env.VERCEL_GIT_COMMIT_SHA) return undefined;
  return claims;
}

export function fixtureNotFound() {
  return new Response(null, { status: 404 });
}
