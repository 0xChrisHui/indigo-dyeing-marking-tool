import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bootstrapMigration, safeMigration } from "../.github/scripts/migrate-schema.mjs";
import { classifyMainMerge } from "../.github/scripts/release-rules.mjs";

describe("safeMigration", () => {
  const later = "20261201000000_checkout_orders.sql";

  it("accepts additive statements", () => {
    expect(() => safeMigration("alter table orders add column note text;\n", later, "test")).not.toThrow();
  });

  it("refuses a bare carriage return, which PostgreSQL treats as the end of a line comment", () => {
    // The stripping regex sees one long comment; PostgreSQL would run the second statement.
    expect(() => safeMigration("create table a (id integer); --\rdrop table b;", later, "test")).toThrow(/LF line endings/);
    expect(() => safeMigration("create table a (id integer);\r\n", later, "test")).toThrow(/LF line endings/);
    expect(() => safeMigration("create table a (id integer);\u2028", later, "test")).toThrow();
    expect(() => safeMigration("create table a (id integer);\0", later, "test")).toThrow();
  });

  it("applies the additive allowlist to every file except the exact bootstrap migration", () => {
    const rewrite = "update regions set fx = 1;";
    expect(() => safeMigration(rewrite, "20261201000000_foundation_schema.sql", "test")).toThrow(/additive/);
    expect(() => safeMigration(rewrite, "20261201000000_foundation_other.sql", "test")).toThrow(/additive/);
  });

  it("still admits the reviewed bootstrap file", () => {
    const source = readFileSync(new URL("../supabase/migrations/" + bootstrapMigration, import.meta.url), "utf8");
    expect(() => safeMigration(source, bootstrapMigration, "test")).not.toThrow();
  });
});

describe("foundation migration naming in the release chain", () => {
  it("does not let a later migration reuse the bootstrap name", () => {
    expect(classifyMainMerge("fix/foundation-1", [["A", "supabase/migrations/20261201000000_foundation_schema.sql"]])).toBeUndefined();
    expect(classifyMainMerge("fix/foundation-1", [["A", "supabase/migrations/20261201000000_foundation_schema_extra.sql"]])).toBe("foundation");
  });
});
