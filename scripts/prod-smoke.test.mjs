import { describe, expect, it } from "vitest";
import { checkHealth, evaluateHealth, originPattern, privateProbe, probes } from "../.github/scripts/prod-smoke.mjs";

const revision = "a".repeat(40);
const healthy = { target: "production", revision, schemaMode: "shared", isolation: true };

describe("production smoke", () => {
  it("accepts a healthy production summary and pins the expected revision", () => {
    expect(checkHealth(healthy)).toEqual([]);
    expect(checkHealth(healthy, revision)).toEqual([]);
    expect(checkHealth(healthy, "b".repeat(40))).toEqual(["revision differs from the expected commit"]);
  });

  it.each([
    [{ target: "manual-test" }, "target is not production"],
    [{ revision: "local" }, "revision is not a full commit"],
    [{ schemaMode: "disposable" }, "schema mode is not shared"],
    [{ isolation: false }, "isolation self-check did not pass"],
    [{ isolation: undefined }, "isolation self-check did not pass"],
    [{ realCalls: 0 }, "response still carries realCalls (older build)"],
    [{ modes: {} }, "response still carries modes (older build)"],
  ])("flags %j", (change, problem) => {
    expect(checkHealth({ ...healthy, ...change })).toContain(problem);
  });

  it("only accepts an HTTPS origin without a path and a plain private fixture path", () => {
    expect(originPattern.test("https://example.test")).toBe(true);
    expect(originPattern.test("http://example.test")).toBe(false);
    expect(originPattern.test("https://example.test/path")).toBe(false);
    expect(privateProbe("/fixtures/private-sample")).toBeDefined();
    for (const path of ["/debug", "/a/../b", "relative", "", undefined, "/a?x=1"]) expect(privateProbe(path)).toBeUndefined();
  });

  it("probes the closed entrances and never expects a success from them", () => {
    const closed = probes.filter(([label]) => label !== "Homepage" && label !== "Region home");
    expect(closed.length).toBeGreaterThanOrEqual(12);
    for (const [, , , accepted] of closed) expect(accepted.test("200")).toBe(false);
    expect(probes.find(([label]) => label === "Diagnostics page")?.[3].test("404")).toBe(true);
  });

  it("treats a 503 isolation failure as a failure and reports its status code", () => {
    expect(evaluateHealth(503, undefined)).toEqual(["health answered HTTP 503"]);
    expect(evaluateHealth(200, healthy)).toEqual([]);
    expect(evaluateHealth(200, { ...healthy, isolation: false })).toContain("isolation self-check did not pass");
  });
});
