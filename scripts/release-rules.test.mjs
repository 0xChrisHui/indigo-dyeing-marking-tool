import { describe, expect, it } from "vitest";
import { classifyMainMerge, isLockedDataFix, isMainSync, isProductionRelease, maxSyncFiles } from "../.github/scripts/release-rules.mjs";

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

describe("isMainSync", () => {
  const blob = "a".repeat(40);
  const change = (status, path, mode = "100644") => [status, path, blob, mode];
  const everything = () => true;
  const nothing = () => false;

  it("accepts added and modified ordinary files whose content is already on main", () => {
    expect(isMainSync("fix/foundation-14", [change("M", "src/lib/access.ts"), change("A", "docs/wiring.md"), change("A", "e2e/acceptance/admin.spec.ts")], everything)).toBe(true);
  });

  it("asks main about each path and blob", () => {
    const asked = [];
    isMainSync("fix/foundation-14", [change("M", "docs/plan.md"), change("A", "src/features/admin/index.ts")], (path, id) => { asked.push([path, id]); return true; });
    expect(asked).toEqual([["docs/plan.md", blob], ["src/features/admin/index.ts", blob]]);
  });

  it("rejects content that main never had, even for one file among many", () => {
    expect(isMainSync("fix/foundation-14", [change("M", "docs/plan.md")], nothing)).toBe(false);
    expect(isMainSync("fix/foundation-14", [change("M", "docs/plan.md"), change("M", "src/lib/access.ts")], (path) => path === "docs/plan.md")).toBe(false);
  });

  it("rejects deletions, renames, links and executables", () => {
    expect(isMainSync("fix/foundation-14", [change("D", "docs/plan.md")], everything)).toBe(false);
    expect(isMainSync("fix/foundation-14", [change("R", "docs/plan.md")], everything)).toBe(false);
    expect(isMainSync("fix/foundation-14", [change("A", "docs/link.md", "120000")], everything)).toBe(false);
    expect(isMainSync("fix/foundation-14", [change("A", "scripts/run.sh", "100755")], everything)).toBe(false);
  });

  it("covers flat pipeline files only when their content is already on main", () => {
    for (const path of [".github/workflows/e2e.yml", ".github/scripts/guard.mjs", ".github/protected-paths.txt"]) {
      expect(isMainSync("fix/foundation-14", [change("M", path)], everything), path).toBe(true);
      expect(isMainSync("fix/foundation-14", [change("M", path)], nothing), path).toBe(false);
    }
  });

  it("never covers other .github paths, nested files, migrations or the generated types", () => {
    for (const path of [".github/CODEOWNERS", ".github/rulesets/main.json", ".github/scripts/sub/x.mjs", ".github/workflows/sub/x.yml", ".github/dependabot.yml", ".github", ".GITHUB/workflows/e2e.yml", ".github/Workflows/e2e.yml", ".github/workflows/../outside.yml", "supabase/migrations/20261201000000_checkout_x.sql", "src/lib/database.types.ts"]) {
      expect(isMainSync("fix/foundation-14", [change("M", path)], everything), path).toBe(false);
    }
  });

  it("only serves foundation fix branches and bounds the size", () => {
    expect(isMainSync("module/checkout", [change("M", "docs/plan.md")], everything)).toBe(false);
    expect(isMainSync("fix/checkout-1", [change("M", "docs/plan.md")], everything)).toBe(false);
    expect(isMainSync("fix/foundation-0", [change("M", "docs/plan.md")], everything)).toBe(false);
    expect(isMainSync("fix/foundation-14", [], everything)).toBe(false);
    const many = Array.from({ length: maxSyncFiles + 1 }, (_, index) => change("M", "docs/file-" + index + ".md"));
    expect(isMainSync("fix/foundation-14", many, everything)).toBe(false);
    expect(isMainSync("fix/foundation-14", many.slice(0, maxSyncFiles), everything)).toBe(true);
  });
});

describe("isProductionRelease", () => {
  const ref = "a".repeat(40);
  const repository = "owner/project";
  const pr = { base: { ref: "main" }, merged_at: "2026-12-20T00:00:00Z", head: { repo: { full_name: repository } },
    merged_by: { login: "maintainer" }, merge_commit_sha: "b".repeat(40) };
  const accepted = { pr, ref, maintainer: "maintainer", repository, reviewedSha: ref, containedInMerge: true };

  it("accepts a maintainer-merged main pull request that contains the independently confirmed SHA", () => {
    expect(isProductionRelease(accepted)).toBe(true);
  });

  it.each([
    ["an unconfirmed SHA", { reviewedSha: undefined }],
    ["a confirmation for a different SHA", { reviewedSha: "c".repeat(40) }],
    ["a SHA outside the merge", { containedInMerge: false }],
    ["a short SHA", { ref: "abc123", reviewedSha: "abc123" }],
    ["a missing maintainer", { maintainer: undefined }],
    ["an open pull request", { pr: { ...pr, merged_at: null } }],
    ["a pull request into another branch", { pr: { ...pr, base: { ref: "integration" } } }],
    ["a fork pull request", { pr: { ...pr, head: { repo: { full_name: "other/project" } } } }],
    ["a merge by someone else", { pr: { ...pr, merged_by: { login: "machine" } } }],
  ])("rejects %s", (_name, change) => {
    expect(isProductionRelease({ ...accepted, ...change })).toBe(false);
  });
});

