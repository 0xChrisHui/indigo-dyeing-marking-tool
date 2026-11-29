import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { authorizeFixture } from "./authorize";
import { acceptanceCookie, maxTokenSeconds, mintToken, verifyToken, type AcceptanceClaims } from "./token";

vi.mock("server-only", () => ({}));

const pair = () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return {
    signing: privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"),
    verify: publicKey.export({ type: "spki", format: "der" }).toString("base64"),
  };
};
const keys = pair();
const other = pair();
const sha = "a".repeat(40);
const nowSeconds = 1_800_000_000;
const nowMs = nowSeconds * 1000;
const claims = (extra: Partial<AcceptanceClaims> = {}): AcceptanceClaims => ({
  modules: ["customize"], sha, iat: nowSeconds, exp: nowSeconds + 600, ...extra,
});
const request = (token?: string) => new Request("https://preview.invalid/api/customize/acceptance", {
  headers: token ? { cookie: "other=1; " + acceptanceCookie + "=" + token } : {},
});
const previewEnv = {
  VERCEL_ENV: "preview", TARGET_KIND: "test", ACCEPTANCE_SCHEMA_MODE: "disposable",
  ACCEPTANCE_VERIFY_KEY: keys.verify, VERCEL_GIT_COMMIT_SHA: sha,
};

describe("token", () => {
  it("round-trips valid claims", () => {
    expect(verifyToken(keys.verify, mintToken(keys.signing, claims()), nowMs)).toEqual(claims());
  });

  it("cannot be minted from the public key, which is all a preview holds", () => {
    expect(() => mintToken(keys.verify, claims())).toThrow();
    expect(() => mintToken(undefined, claims())).toThrow();
  });

  it("rejects a token signed by another key, or checked without a key", () => {
    const token = mintToken(keys.signing, claims());
    expect(verifyToken(other.verify, token, nowMs)).toBeUndefined();
    expect(verifyToken(undefined, token, nowMs)).toBeUndefined();
    expect(verifyToken("not-a-key", token, nowMs)).toBeUndefined();
    expect(verifyToken(keys.signing, token, nowMs)).toBeUndefined();
  });

  it("rejects an altered payload or signature", () => {
    const [version, body, signature] = mintToken(keys.signing, claims()).split(".");
    const forged = Buffer.from(JSON.stringify(claims({ modules: "*" }))).toString("base64url");
    expect(verifyToken(keys.verify, [version, forged, signature].join("."), nowMs)).toBeUndefined();
    expect(verifyToken(keys.verify, [version, body, signature?.slice(1)].join("."), nowMs)).toBeUndefined();
    expect(verifyToken(keys.verify, "v1." + body + "." + signature, nowMs)).toBeUndefined();
    expect(verifyToken(keys.verify, "garbage", nowMs)).toBeUndefined();
  });

  it("rejects expired tokens and tokens issued in the future", () => {
    const token = mintToken(keys.signing, claims());
    expect(verifyToken(keys.verify, token, nowMs + 601_000)).toBeUndefined();
    expect(verifyToken(keys.verify, mintToken(keys.signing, claims({ iat: nowSeconds + 3000, exp: nowSeconds + 3600 })), nowMs)).toBeUndefined();
  });

  it("refuses to mint a token that lives longer than the maximum", () => {
    expect(() => mintToken(keys.signing, claims({ exp: nowSeconds + maxTokenSeconds + 1 }))).toThrow();
    expect(mintToken(keys.signing, claims({ exp: nowSeconds + maxTokenSeconds }))).toMatch(/^v2\./);
  });

  it("refuses claims with a bad revision or module list", () => {
    expect(() => mintToken(keys.signing, claims({ sha: "abc" }))).toThrow();
    expect(() => mintToken(keys.signing, claims({ modules: [] }))).toThrow();
    expect(() => mintToken(keys.signing, claims({ modules: ["Customize"] }))).toThrow();
  });
});

describe("authorizeFixture", () => {
  const token = mintToken(keys.signing, claims());

  it("accepts a valid token for the named module on the matching revision", () => {
    expect(authorizeFixture(request(token), "customize", previewEnv, nowMs)).toEqual(claims());
  });

  it("accepts a wildcard token for any module", () => {
    const all = mintToken(keys.signing, claims({ modules: "*" }));
    expect(authorizeFixture(request(all), "checkout", previewEnv, nowMs)).toBeDefined();
  });

  it("rejects another module and a token for another revision", () => {
    expect(authorizeFixture(request(token), "checkout", previewEnv, nowMs)).toBeUndefined();
    expect(authorizeFixture(request(token), "customize", { ...previewEnv, VERCEL_GIT_COMMIT_SHA: "b".repeat(40) }, nowMs)).toBeUndefined();
  });

  it("rejects a missing token, an expired token and a token in the wrong place", () => {
    expect(authorizeFixture(request(), "customize", previewEnv, nowMs)).toBeUndefined();
    expect(authorizeFixture(request(token), "customize", previewEnv, nowMs + 700_000)).toBeUndefined();
    const header = new Request("https://preview.invalid/x", { headers: { authorization: "Bearer " + token, "x-acceptance-token": token } });
    expect(authorizeFixture(header, "customize", previewEnv, nowMs)).toBeUndefined();
  });

  it("is closed on production, on manual-test and without the verification key", () => {
    expect(authorizeFixture(request(token), "customize", { ...previewEnv, VERCEL_ENV: "production" }, nowMs)).toBeUndefined();
    expect(authorizeFixture(request(token), "customize", { ...previewEnv, TARGET_KIND: "manual-test" }, nowMs)).toBeUndefined();
    expect(authorizeFixture(request(token), "customize", { ...previewEnv, ACCEPTANCE_VERIFY_KEY: undefined }, nowMs)).toBeUndefined();
  });

  it("stays closed on Vercel unless the disposable schema mode is on", () => {
    expect(authorizeFixture(request(token), "customize", { ...previewEnv, ACCEPTANCE_SCHEMA_MODE: undefined }, nowMs)).toBeUndefined();
    expect(authorizeFixture(request(token), "customize", { ...previewEnv, ACCEPTANCE_SCHEMA_MODE: "shared" }, nowMs)).toBeUndefined();
    expect(authorizeFixture(request(token), "customize", { ...previewEnv, VERCEL_ENV: "development" }, nowMs)).toBeUndefined();
  });

  it("does not bind the revision or need the mode for a local run without VERCEL_ENV", () => {
    const local = { TARGET_KIND: "test", ACCEPTANCE_VERIFY_KEY: keys.verify };
    expect(authorizeFixture(request(token), "customize", local, nowMs)).toBeDefined();
  });
});
