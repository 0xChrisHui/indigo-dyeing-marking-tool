import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { verifyModules } from "../.ai/bin/batch-state.mjs";

const plan = JSON.parse(readFileSync(new URL("../docs/modules.json", import.meta.url), "utf8"));

describe("docs/modules.json", () => {
  it("passes the batch planner's own validation", () => {
    expect(() => verifyModules(plan.modules)).not.toThrow();
  });

  // plan 0.5: a module's worker flips only its own delivery flag. The task text is built from writablePaths, so a
  // missing entry makes the worker park the module even though the guard would accept the change.
  it("lists each module's own delivery flag, and only its own", () => {
    for (const { id, writablePaths } of plan.modules) {
      const flags = writablePaths.filter((path) => path.startsWith("e2e/acceptance/delivered/"));
      if (id === "foundation") expect(flags).toEqual([]);
      else {
        expect(flags, id).toEqual(["e2e/acceptance/delivered/" + id + ".json"]);
        expect(existsSync(new URL("../" + flags[0], import.meta.url)), id).toBe(true);
      }
    }
  });
});
