import { describe, expect, it } from "vitest";
import { columnType, schemaTypes } from "../.github/scripts/schema-types.mjs";

const column = (data_type, udt_name = data_type, extra = {}) => ({
  table_name: "t", column_name: "c", data_type, udt_name, is_nullable: "NO", column_default: null, is_identity: "NO", ...extra,
});

describe("columnType", () => {
  it("keeps the scalar mappings unchanged", () => {
    expect(columnType(column("text"))).toBe("string");
    expect(columnType(column("integer", "int4"))).toBe("number");
    expect(columnType(column("boolean", "bool"))).toBe("boolean");
    expect(columnType(column("jsonb"))).toBe("Json");
    expect(columnType(column("bytea"))).toBe("string");
    expect(columnType(column("timestamp with time zone", "timestamptz"))).toBe("string");
  });

  it("maps array columns by their element type", () => {
    expect(columnType(column("ARRAY", "_text"))).toBe("string[]");
    expect(columnType(column("ARRAY", "_uuid"))).toBe("string[]");
    expect(columnType(column("ARRAY", "_int4"))).toBe("number[]");
    expect(columnType(column("ARRAY", "_bool"))).toBe("boolean[]");
    expect(columnType(column("ARRAY", "_jsonb"))).toBe("Json[]");
  });

  it("still refuses a type it does not know, including unknown array elements", () => {
    expect(columnType(column("interval"))).toBeUndefined();
    expect(columnType(column("ARRAY", "_interval"))).toBeUndefined();
    expect(columnType(column("USER-DEFINED", "citext"))).toBeUndefined();
  });
});

describe("schemaTypes", () => {
  const client = (rows) => ({ query: async () => ({ rows }) });

  it("renders an array column as a typed, nullable-aware property", async () => {
    const output = await schemaTypes(client([
      column("uuid", "uuid", { column_name: "id", column_default: "gen_random_uuid()" }),
      column("ARRAY", "_text", { column_name: "tags", is_nullable: "YES" }),
    ]), "business_test");
    expect(output).toContain('"tags": string[] | null;');
    expect(output).toContain('"tags"?: string[] | null;');
    expect(output).toContain('"id"?: string;');
  });

  it("produces the same output as before for tables without array columns", async () => {
    const rows = [column("text", "text", { column_name: "a" }), column("integer", "int4", { column_name: "b", is_nullable: "YES" })];
    const output = await schemaTypes(client(rows), "business_test");
    expect(output).toContain('"a": string;');
    expect(output).toContain('"b": number | null;');
  });

  it("fails loudly for an unsupported column type", async () => {
    await expect(schemaTypes(client([column("interval")]), "business_test")).rejects.toThrow(/trusted type generator/);
  });
});
