import { describe, expect, it } from "vitest";
import { classifyMainMerge, isLockedDataFix } from "../.github/scripts/release-rules.mjs";

const migration = (name) => "supabase/migrations/" + name;

describe("classifyMainMerge", () => {
  it("accepts a main merge that touches neither migrations nor generated types", () => {
    expect(classifyMainMerge("docs/field-notes", [["M", "docs/field-notes.md"]])).toBe("none");
    expect(classifyMainMerge("e3/c2-record", [])).toBe("none");
  });

  it("accepts a types-only change from a foundation fix branch or from integration, and nothing else", () => {
    const types = [["M", "src/lib/database.types.ts"]];
    expect(classifyMainMerge("fix/foundation-2", types)).toBe("types");
    expect(classifyMainMerge("integration", types)).toBe("types");
    expect(classifyMainMerge("docs/x", types)).toBeUndefined();
    expect(classifyMainMerge("module/storefront", types)).toBeUndefined();
    expect(classifyMainMerge("fix/foundation-0", types)).toBeUndefined();
  });

  it("rejects generated types bundled with other changes, and added or deleted type files", () => {
    expect(classifyMainMerge("fix/foundation-2", [["M", "src/lib/database.types.ts"], ["M", "docs/plan.md"]])).toBeUndefined();
    expect(classifyMainMerge("integration", [["M", "src/lib/database.types.ts"], ["A", "supabase/migrations/20261201000000_foundation_x.sql"]])).toBeUndefined();
    expect(classifyMainMerge("integration", [["A", "src/lib/database.types.ts"]])).toBeUndefined();
    expect(classifyMainMerge("integration", [["D", "src/lib/database.types.ts"]])).toBeUndefined();
  });

  it("accepts new foundation migrations only from a fix/foundation-N branch", () => {
    const added = [["A", migration("20261129180000_foundation_sample_designs_write.sql")], ["M", "src/lib/jobs/runner.ts"]];
    expect(classifyMainMerge("fix/foundation-1", added)).toBe("foundation");
    expect(classifyMainMerge("docs/x", added)).toBeUndefined();
    expect(classifyMainMerge("module/storefront", added)).toBeUndefined();
    expect(classifyMainMerge("fix/foundation-0", added)).toBeUndefined();
  });

  it("rejects edits, deletions and non-foundation migration names", () => {
    expect(classifyMainMerge("fix/foundation-1", [["M", migration("20261129000000_foundation_schema.sql")]])).toBeUndefined();
    expect(classifyMainMerge("fix/foundation-1", [["D", migration("20261129000000_foundation_schema.sql")]])).toBeUndefined();
    expect(classifyMainMerge("fix/foundation-1", [["A", migration("20261129190000_storefront_contact.sql")]])).toBeUndefined();
    expect(classifyMainMerge("fix/foundation-1", [["A", migration("20261129190000_foundation_x.sql")], ["A", migration("20261129190001_checkout_x.sql")]])).toBeUndefined();
    expect(classifyMainMerge("fix/foundation-1", [["A", "supabase/migrations/sub/20261129190000_foundation_x.sql"]])).toBeUndefined();
  });
});

describe("isLockedDataFix", () => {
  const labels = "M" + String.fromCharCode(9) + "e2e/support/labels.ts";

  it("accepts exactly one modification of a listed locked data file from a foundation fix branch", () => {
    expect(isLockedDataFix("fix/foundation-7", labels)).toBe(true);
  });

  it("also accepts the crypto addresses file, and still only one file at a time", () => {
    const addresses = "M" + String.fromCharCode(9) + "src/lib/crypto/addresses.ts";
    expect(isLockedDataFix("fix/foundation-9", addresses)).toBe(true);
    expect(isLockedDataFix("module/payments", addresses)).toBe(false);
    expect(isLockedDataFix("fix/foundation-9", addresses + String.fromCharCode(10) + "M" + String.fromCharCode(9) + "e2e/support/labels.ts")).toBe(false);
    expect(isLockedDataFix("fix/foundation-9", "M" + String.fromCharCode(9) + "src/lib/crypto/other.ts")).toBe(false);
  });

  it("rejects other branches, other files, added or deleted files, and bundled changes", () => {
    expect(isLockedDataFix("module/checkout", labels)).toBe(false);
    expect(isLockedDataFix("fix/checkout-1", labels)).toBe(false);
    expect(isLockedDataFix("fix/foundation-0", labels)).toBe(false);
    expect(isLockedDataFix("fix/foundation-7", "M" + String.fromCharCode(9) + "e2e/support/required-tests.json")).toBe(false);
    expect(isLockedDataFix("fix/foundation-7", "A" + String.fromCharCode(9) + "e2e/support/labels.ts")).toBe(false);
    expect(isLockedDataFix("fix/foundation-7", "D" + String.fromCharCode(9) + "e2e/support/labels.ts")).toBe(false);
    expect(isLockedDataFix("fix/foundation-7", labels + String.fromCharCode(10) + "M" + String.fromCharCode(9) + "docs/plan.md")).toBe(false);
    expect(isLockedDataFix("fix/foundation-7", "")).toBe(false);
  });
});
