import { describe, expect, it } from "vitest";
import { classifyMainMerge } from "../.github/scripts/release-rules.mjs";

const migration = (name) => "supabase/migrations/" + name;

describe("classifyMainMerge", () => {
  it("accepts a main merge that touches neither migrations nor generated types", () => {
    expect(classifyMainMerge("docs/field-notes", [["M", "docs/field-notes.md"]])).toBe("none");
    expect(classifyMainMerge("e3/c2-record", [])).toBe("none");
  });

  it("rejects generated type changes on any branch", () => {
    expect(classifyMainMerge("fix/foundation-2", [["M", "src/lib/database.types.ts"]])).toBeUndefined();
    expect(classifyMainMerge("docs/x", [["M", "src/lib/database.types.ts"]])).toBeUndefined();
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
