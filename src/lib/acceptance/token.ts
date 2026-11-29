import { createPrivateKey, createPublicKey, sign, verify } from "node:crypto";

// Short-lived, scoped credential for the acceptance fixture endpoints, signed with Ed25519. The trusted CI step
// holds the private key (ACCEPTANCE_SIGNING_KEY, a GitHub secret only); the application holds just the public
// key (ACCEPTANCE_VERIFY_KEY), so code running in a preview can verify tokens but can never mint one.
// Keys are base64 of the DER encoding (PKCS#8 for the private key, SPKI for the public key).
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
const domain = "indigo-acceptance.v2.";
const clockSkewSeconds = 60;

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

export function mintToken(privateKey: string | undefined, claims: AcceptanceClaims): string {
  if (!privateKey) throw new Error("Provide the acceptance signing key.");
  if (!validClaims(claims, claims.iat)) throw new Error("Mint only well-formed claims within the token lifetime.");
  const key = createPrivateKey({ key: Buffer.from(privateKey, "base64"), format: "der", type: "pkcs8" });
  if (key.asymmetricKeyType !== "ed25519") throw new Error("Use an Ed25519 signing key.");
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return "v2." + body + "." + sign(null, Buffer.from(domain + body), key).toString("base64url");
}

export function verifyToken(publicKey: string | undefined, token: string | undefined, nowMs = Date.now()): AcceptanceClaims | undefined {
  if (!publicKey || !token) return undefined;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v2" || !parts[1] || !parts[2]) return undefined;
  try {
    const key = createPublicKey({ key: Buffer.from(publicKey, "base64"), format: "der", type: "spki" });
    if (key.asymmetricKeyType !== "ed25519" || !verify(null, Buffer.from(domain + parts[1]), key, Buffer.from(parts[2], "base64url"))) return undefined;
    const claims: unknown = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return validClaims(claims, Math.floor(nowMs / 1000)) ? claims : undefined;
  } catch {
    return undefined;
  }
}
