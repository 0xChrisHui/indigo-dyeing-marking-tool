import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../db/server", () => ({ withDatabase: vi.fn() }));

import { deriveRun } from "./derive";
import { parseIdentity } from "./runs";

const identity = { runId: "e2e-11111111-1111-1111-1111-111111111111", owner: "fixture-22222222-2222-2222-2222-222222222222" };

describe("deriveRun", () => {
  it("is deterministic for the same run and module", () => {
    expect(deriveRun(identity, "checkout")).toEqual(deriveRun(identity, "checkout"));
  });

  it("gives every module its own run and owner, different from the original", () => {
    const checkout = deriveRun(identity, "checkout");
    const customize = deriveRun(identity, "customize");
    expect(checkout.runId).not.toBe(customize.runId);
    expect(checkout.owner).not.toBe(customize.owner);
    for (const derived of [checkout, customize]) {
      expect(derived.runId).not.toBe(identity.runId);
      expect(derived.owner).not.toBe(identity.owner);
    }
  });

  it("never shares a child owner between two parent runs that share an owner", () => {
    const other = { runId: "e2e-33333333-3333-4333-8333-333333333333", owner: identity.owner };
    expect(deriveRun(other, "checkout").owner).not.toBe(deriveRun(identity, "checkout").owner);
  });

  it("depends on the whole identity, so another run derives another run", () => {
    const other = { runId: "e2e-33333333-3333-3333-3333-333333333333", owner: identity.owner };
    expect(deriveRun(other, "checkout").runId).not.toBe(deriveRun(identity, "checkout").runId);
  });

  it("produces ids that pass the same synthetic-run validation as any fixture run", () => {
    for (const moduleId of ["checkout", "customize", "ig-drafts"]) {
      const derived = deriveRun(identity, moduleId);
      expect(parseIdentity(derived), moduleId).toEqual(derived);
    }
  });

  it("refuses a parent that is not a synthetic run identity", () => {
    for (const bad of [{ runId: "x", owner: identity.owner }, { runId: identity.runId, owner: "x" }, { runId: "", owner: "" }]) {
      expect(() => deriveRun(bad, "checkout")).toThrow();
    }
  });

  it("refuses a module name longer than the registry accepts", () => {
    expect(() => deriveRun(identity, "a".repeat(41))).toThrow();
    expect(deriveRun(identity, "a".repeat(40)).runId).toMatch(/^e2e-/);
  });

  it("refuses a module id that is not a module id", () => {
    for (const bad of ["", "Checkout", "a b", "../x", "checkout:1"]) expect(() => deriveRun(identity, bad), bad).toThrow();
  });
});
