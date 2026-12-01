import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bootstrapMigration, safeMigration, stripSyntax } from "../.github/scripts/migrate-schema.mjs";
import { classifyMainMerge } from "../.github/scripts/release-rules.mjs";

describe("safeMigration", () => {
  const later = "20261201000000_checkout_orders.sql";

  it("accepts additive statements", () => {
    expect(() => safeMigration("alter table orders add column note text;\n", later, "test")).not.toThrow();
  });

  it.each(["test", "prod"])("accepts table SELECT revocations on orders for each business role in %s", (scope) => {
    const source = 'REVOKE SELECT ON orders FROM :"web_role";\n' +
      '-- the order worker keeps only the columns needed by its jobs;\n' +
      'revoke select on orders from :"worker_role";\n' +
      'grant select (id, status, is_test, acceptance_run) on orders to :"worker_role";\n';
    expect(safeMigration(source, later, scope)).toBe(
      `REVOKE SELECT ON orders FROM ${scope}_web;\n` +
      '-- the order worker keeps only the columns needed by its jobs;\n' +
      `revoke select on orders from ${scope}_worker;\n` +
      `grant select (id, status, is_test, acceptance_run) on orders to ${scope}_worker;\n`,
    );
  });

  it.each([
    'revoke all on orders from :"worker_role";',
    'revoke insert on orders from :"worker_role";',
    'revoke update on orders from :"worker_role";',
    'revoke delete on orders from :"worker_role";',
    'revoke select (id) on orders from :"worker_role";',
    'revoke select on orders from public;',
    'revoke select on orders from :"other_role";',
    'revoke select on orders from test_worker;',
    'revoke select on order_items from :"worker_role";',
    'revoke select on business_test.orders from :"worker_role";',
    'revoke select on orders, order_items from :"worker_role";',
    'revoke select on orders from :"worker_role", :"web_role";',
    'revoke select on orders from :"worker_role" cascade;',
    'revoke grant option for select on orders from :"worker_role";',
  ])("rejects revocation outside the orders table SELECT contract: %s", (source) => {
    expect(() => safeMigration(source, later, "test")).toThrow();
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

  it("is not fooled by a quote inside a comment or a comment marker inside a string", () => {
    // A quote in a comment used to open a "literal" that swallowed the next statement.
    const hidden = ["create table a (id integer);", "-- '", "drop table b; --'", ""].join("\n");
    expect(() => safeMigration(hidden, later, "test")).toThrow(/schema-relative additive/);
    const apostrophe = ["alter table a add column b text;", "-- it's fine", "create table c (id integer);", ""].join("\n");
    expect(() => safeMigration(apostrophe, later, "test")).not.toThrow();
    expect(() => safeMigration("create table a (note text default '-- not a comment');\ndrop table b;", later, "test")).toThrow();
    expect(() => safeMigration("create table a (id integer default 'open", later, "test")).toThrow(/Close every quoted literal/);
  });

  it("strips literals and comments the way PostgreSQL reads them", () => {
    expect(stripSyntax("a 'x''y' b -- c 'd\ne")).toBe("a '' b \ne");
    expect(stripSyntax("select '--';")).toBe("select '';");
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
