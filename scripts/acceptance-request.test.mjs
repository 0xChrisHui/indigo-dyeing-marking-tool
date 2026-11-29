import { describe, expect, it } from "vitest";
import { validateRequest } from "../.github/scripts/acceptance-request.mjs";

const repository = "owner/repo";
const sha = "a".repeat(40);
const pull = (extra = {}) => ({
  number: 7, state: "open", head: { sha, repo: { full_name: repository } }, base: { ref: "integration" }, ...extra,
});

describe("validateRequest", () => {
  it("acts on a build for the current head of an open in-repository pull request", () => {
    expect(validateRequest({ kind: "build", sha, pr: 7 }, pull(), repository)).toEqual({ act: true, kind: "build", sha });
  });

  it("acts on a release only after the pull request closed", () => {
    expect(validateRequest({ kind: "release", sha, pr: 7 }, pull({ state: "closed" }), repository)).toEqual({ act: true, kind: "release", sha });
    expect(validateRequest({ kind: "release", sha, pr: 7 }, pull(), repository).act).toBe(false);
  });

  it("skips a build for a head that is no longer current or a pull request that is no longer open", () => {
    expect(validateRequest({ kind: "build", sha: "b".repeat(40), pr: 7 }, pull(), repository).act).toBe(false);
    expect(validateRequest({ kind: "build", sha, pr: 7 }, pull({ state: "closed" }), repository).act).toBe(false);
  });

  it("rejects a malformed request", () => {
    for (const meta of [null, {}, { kind: "drop", sha, pr: 7 }, { kind: "build", sha: "short", pr: 7 }, { kind: "build", sha, pr: "7" }, { kind: "build", sha, pr: 0 }]) {
      expect(() => validateRequest(meta, pull(), repository)).toThrow(/Malformed/);
    }
  });

  it("rejects a request that points at another pull request, a fork or another base branch", () => {
    expect(() => validateRequest({ kind: "build", sha, pr: 8 }, pull(), repository)).toThrow();
    expect(() => validateRequest({ kind: "build", sha, pr: 7 }, pull({ head: { sha, repo: { full_name: "fork/repo" } } }), repository)).toThrow();
    expect(() => validateRequest({ kind: "build", sha, pr: 7 }, pull({ base: { ref: "main" } }), repository)).toThrow();
  });
});
