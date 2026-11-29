import { describe, expect, it, vi } from "vitest";
import { authorizeFixture } from "./authorize";
import { acceptanceCookie, maxTokenSeconds, mintToken, verifyToken, type AcceptanceClaims } from "./token";

vi.mock("server-only", () => ({}));

const secret = "s".repeat(40);
const sha = "a".repeat(40);
const nowSeconds = 1_800_000_000;
const nowMs = nowSeconds * 1000;
const claims = (extra: Partial<AcceptanceClaims> = {}): AcceptanceClaims => ({
  modules: ["customize"], sha, iat: nowSeconds, exp: nowSeconds + 600, ...extra,
});
const request = (token?: string) => new Request("https://preview.invalid/api/customize/acceptance", {
  headers: token ? { cookie: "other=1; " + acceptanceCookie + "=" + token } : {},
});
const previewEnv = { VERCEL_ENV: "preview", TARGET_KIND: "test", ACCEPTANCE_SIGNING_SECRET: secret, VERCEL_GIT_COMMIT_SHA: sha };

describe("token", () => {
  it("round-trips valid claims", () => {
    expect(verifyToken(secret, mintToken(secret, claims()), nowMs)).toEqual(claims());
  });

  it("rejects a missing, short or wrong secret", () => {
    const token = mintToken(secret, claims());
    expect(verifyToken(undefined, token, nowMs)).toBeUndefined();
    expect(verifyToken("short", token, nowMs)).toBeUndefined();
    expect(verifyToken("t".repeat(40), token, nowMs)).toBeUndefined();
    expect(() => mintToken("short", claims())).toThrow();
  });

  it("rejects an altered payload or signature", () => {
    const [version, body, signature] = mintToken(secret, claims()).split(".");
    const forged = Buffer.from(JSON.stringify(claims({ modules: "*" }))).toString("base64url");
    expect(verifyToken(secret, [version, forged, signature].join("."), nowMs)).toBeUndefined();
    expect(verifyToken(secret, [version, body, signature?.slice(1)].join("."), nowMs)).toBeUndefined();
    expect(verifyToken(secret, "v2." + body + "." + signature, nowMs)).toBeUndefined();
    expect(verifyToken(secret, "garbage", nowMs)).toBeUndefined();
  });

  it("rejects expired tokens and tokens issued in the future", () => {
    const token = mintToken(secret, claims());
    expect(verifyToken(secret, token, nowMs + 601_000)).toBeUndefined();
    expect(verifyToken(secret, mintToken(secret, claims({ iat: nowSeconds + 3000, exp: nowSeconds + 3600 })), nowMs)).toBeUndefined();
  });

  it("refuses to mint or accept a token that lives longer than the maximum", () => {
    expect(() => mintToken(secret, claims({ exp: nowSeconds + maxTokenSeconds + 1 }))).toThrow();
    expect(mintToken(secret, claims({ exp: nowSeconds + maxTokenSeconds }))).toMatch(/^v1\./);
  });

  it("refuses claims with a bad revision or module list", () => {
    expect(() => mintToken(secret, claims({ sha: "abc" }))).toThrow();
    expect(() => mintToken(secret, claims({ modules: [] }))).toThrow();
    expect(() => mintToken(secret, claims({ modules: ["Customize"] }))).toThrow();
  });
});

describe("authorizeFixture", () => {
  const token = mintToken(secret, claims());

  it("accepts a valid token for the named module on the matching revision", () => {
    expect(authorizeFixture(request(token), "customize", previewEnv, nowMs)).toEqual(claims());
  });

  it("accepts a wildcard token for any module", () => {
    const all = mintToken(secret, claims({ modules: "*" }));
    expect(authorizeFixture(request(all), "checkout", previewEnv, nowMs)).toBeDefined();
  });

  it("rejects another module", () => {
    expect(authorizeFixture(request(token), "checkout", previewEnv, nowMs)).toBeUndefined();
  });

  it("rejects a token for another revision", () => {
    expect(authorizeFixture(request(token), "customize", { ...previewEnv, VERCEL_GIT_COMMIT_SHA: "b".repeat(40) }, nowMs)).toBeUndefined();
  });

  it("rejects a missing token, an expired token and a token in the wrong place", () => {
    expect(authorizeFixture(request(), "customize", previewEnv, nowMs)).toBeUndefined();
    expect(authorizeFixture(request(token), "customize", previewEnv, nowMs + 700_000)).toBeUndefined();
    const header = new Request("https://preview.invalid/x", { headers: { authorization: "Bearer " + token, "x-acceptance-token": token } });
    expect(authorizeFixture(header, "customize", previewEnv, nowMs)).toBeUndefined();
  });

  it("is closed on production, on manual-test and without the signing secret", () => {
    expect(authorizeFixture(request(token), "customize", { ...previewEnv, VERCEL_ENV: "production" }, nowMs)).toBeUndefined();
    expect(authorizeFixture(request(token), "customize", { ...previewEnv, TARGET_KIND: "manual-test" }, nowMs)).toBeUndefined();
    expect(authorizeFixture(request(token), "customize", { ...previewEnv, ACCEPTANCE_SIGNING_SECRET: undefined }, nowMs)).toBeUndefined();
  });

  it("does not bind the revision for a local run without VERCEL_ENV", () => {
    const local = { TARGET_KIND: "test", ACCEPTANCE_SIGNING_SECRET: secret };
    expect(authorizeFixture(request(token), "customize", local, nowMs)).toBeDefined();
  });
});
