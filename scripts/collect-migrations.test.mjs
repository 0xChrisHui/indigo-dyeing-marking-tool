import { describe, expect, it } from "vitest";
import { checkAdditions } from "../.github/scripts/collect-migrations.mjs";

const add = (name) => ["A", "supabase/migrations/" + name];

describe("checkAdditions", () => {
  it("accepts migrations a module adds under its own name", () => {
    expect(() => checkAdditions([add("20261201120000_storefront_contact.sql")], "module/storefront")).not.toThrow();
    expect(() => checkAdditions([], "module/storefront")).not.toThrow();
    expect(() => checkAdditions([add("20261201120000_ig-drafts_packs.sql")], "fix/ig-drafts-2")).not.toThrow();
  });

  it("rejects another module's name, edits, deletions and renames", () => {
    expect(() => checkAdditions([add("20261201120000_checkout_orders.sql")], "module/storefront")).toThrow();
    expect(() => checkAdditions([["M", "supabase/migrations/20261129000000_foundation_schema.sql"]], "module/storefront")).toThrow();
    expect(() => checkAdditions([["D", "supabase/migrations/20261201120000_storefront_contact.sql"]], "module/storefront")).toThrow();
    expect(() => checkAdditions([["R", "supabase/migrations/20261201120000_storefront_contact.sql"]], "module/storefront")).toThrow();
  });

  it("rejects bad timestamps, nested paths and files outside the migration directory", () => {
    expect(() => checkAdditions([add("20261340000000_storefront_x.sql")], "module/storefront")).toThrow();
    expect(() => checkAdditions([["A", "supabase/migrations/sub/20261201120000_storefront_x.sql"]], "module/storefront")).toThrow();
    expect(() => checkAdditions([["A", "src/20261201120000_storefront_x.sql"]], "module/storefront")).toThrow();
  });

  it("serves a report branch only when it changes no migration", () => {
    expect(() => checkAdditions([], "report/2026-11-29")).not.toThrow();
    expect(() => checkAdditions([add("20261201120000_storefront_x.sql")], "report/2026-11-29")).toThrow();
    expect(() => checkAdditions([], "report/yesterday")).toThrow();
  });

  it("only serves module branches", () => {
    expect(() => checkAdditions([], "stage-0")).toThrow();
    expect(() => checkAdditions([], "fix/foundation-1")).toThrow();
    expect(() => checkAdditions([], "feature/x")).toThrow();
  });
});
