import { matchesGlob } from "node:path";
import { describe, expect, it } from "vitest";
import { checkChanges, matchesPattern } from "../.github/scripts/guard.mjs";

describe("matchesPattern", () => {
  it("treats brackets and parentheses in route directories as literal text", () => {
    expect(matchesPattern("src/app/[region]/customize/page.tsx", "src/app/[region]/customize/**")).toBe(true);
    expect(matchesPattern("src/app/[region]/customize/a/b.tsx", "src/app/[region]/customize/**")).toBe(true);
    expect(matchesPattern("src/app/[region]/(legal)/[document]/page.tsx", "src/app/[region]/(legal)/**")).toBe(true);
  });

  it("does not let a bracket act as a character class", () => {
    // node:path matchesGlob reads [region] as one of r, e, g, i, o, n.
    expect(matchesGlob("src/app/r/customize/page.tsx", "src/app/[region]/customize/**")).toBe(true);
    expect(matchesPattern("src/app/r/customize/page.tsx", "src/app/[region]/customize/**")).toBe(false);
    expect(matchesPattern("src/app/region/customize/page.tsx", "src/app/[region]/customize/**")).toBe(false);
  });

  it("keeps other modules' directories out of scope", () => {
    expect(matchesPattern("src/app/[region]/checkout/page.tsx", "src/app/[region]/customize/**")).toBe(false);
    expect(matchesPattern("src/app/[region]/customize-x/page.tsx", "src/app/[region]/customize/**")).toBe(false);
  });

  it("limits a single star to one path segment", () => {
    expect(matchesPattern("supabase/migrations/20261129120000_customize_previews.sql", "supabase/migrations/*_customize_*.sql")).toBe(true);
    expect(matchesPattern("supabase/migrations/sub/20261129120000_customize_previews.sql", "supabase/migrations/*_customize_*.sql")).toBe(false);
    expect(matchesPattern("supabase/migrations/20261129120000_checkout_orders.sql", "supabase/migrations/*_customize_*.sql")).toBe(false);
  });

  it("escapes regular-expression characters in literal text", () => {
    expect(matchesPattern("src/a.b/x.ts", "src/a.b/*.ts")).toBe(true);
    expect(matchesPattern("src/aXb/x.ts", "src/a.b/*.ts")).toBe(false);
  });
});

describe("checkChanges with a route-directory scope", () => {
  const flags = new Map([["storefront.json", '{"delivered":false}']]);
  const run = (path) => checkChanges({
    changes: [{ path, mode: "100644", status: "M" }],
    protectedPaths: [],
    baseBranch: "integration",
    headBranch: "module/storefront",
    delivered: true,
    modules: [{ id: "storefront", writablePaths: ["src/app/[region]/contact/**", "src/app/[region]/page.tsx"] }],
    baseFlags: flags,
    headFlags: flags,
    timestamps: new Set(),
  });

  it("accepts the files the plan grants", () => {
    expect(() => run("src/app/[region]/contact/page.tsx")).not.toThrow();
    expect(() => run("src/app/[region]/page.tsx")).not.toThrow();
  });

  it("rejects a sibling route and a path that only matches the old character class", () => {
    expect(() => run("src/app/[region]/checkout/page.tsx")).toThrow();
    expect(() => run("src/app/r/contact/page.tsx")).toThrow();
  });
});
