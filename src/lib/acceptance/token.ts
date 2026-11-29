import { createHmac, timingSafeEqual } from "node:crypto";

// Short-lived, scoped credential for the acceptance fixture endpoints. The trusted deploy job mints it
// from ACCEPTANCE_SIGNING_SECRET; the application only verifies it. The signing secret itself never
// reaches the browser job, so test code from a pull request cannot mint tokens for other modules.
// This file must stay free of framework imports: the minting script runs it directly under Node.
export const acceptanceCookie = "acceptance_token";
export const maxTokenSeconds = 45 * 60;

export type AcceptanceClaims = Readonly<{
  modules: readonly string[] | "*";
  sha: string;
  iat: number;
  exp: number;
}>;

const moduleId = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const sha = /^[a-f0-9]{40}$/;
const domain = "indigo-acceptance.v1.";
const clockSkewSeconds = 60;

function sign(secret: string, body: string) {
  return createHmac("sha256", secret).update(domain + body).digest();
}

function usableSecret(secret: string | undefined): secret is string {
  return typeof secret === "string" && secret.length >= 32;
}

export function mintToken(secret: string | undefined, claims: AcceptanceClaims): string {
  if (!usableSecret(secret)) throw new Error("Provide an acceptance signing secret of at least 32 characters.");
  if (!validClaims(claims, claims.iat)) throw new Error("Mint only well-formed claims within the token lifetime.");
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return "v1." + body + "." + sign(secret, body).toString("base64url");
}

function validClaims(value: unknown, nowSeconds: number): value is AcceptanceClaims {
  if (typeof value !== "object" || value === null) return false;
  const claims = value as Record<string, unknown>;
  const modules = claims.modules;
  const modulesOk = modules === "*" ||
    (Array.isArray(modules) && modules.length > 0 && modules.length <= 16 &&
      modules.every((entry) => typeof entry === "string" && moduleId.test(entry)));
  return modulesOk && typeof claims.sha === "string" && sha.test(claims.sha) &&
    Number.isInteger(claims.iat) && Number.isInteger(claims.exp) &&
    (claims.exp as number) > nowSeconds && (claims.exp as number) - (claims.iat as number) <= maxTokenSeconds &&
    (claims.exp as number) > (claims.iat as number) && (claims.iat as number) <= nowSeconds + clockSkewSeconds;
}

export function verifyToken(secret: string | undefined, token: string | undefined, nowMs = Date.now()): AcceptanceClaims | undefined {
  if (!usableSecret(secret) || !token) return undefined;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1" || !parts[1] || !parts[2]) return undefined;
  const expected = sign(secret, parts[1]);
  const actual = Buffer.from(parts[2], "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined;
  let claims: unknown;
  try {
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return undefined;
  }
  return validClaims(claims, Math.floor(nowMs / 1000)) ? claims : undefined;
}
