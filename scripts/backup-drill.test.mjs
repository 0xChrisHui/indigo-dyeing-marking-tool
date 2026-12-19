import { describe, expect, it } from "vitest";
import { compare, scratchOptions, sourceOptions } from "../.github/scripts/backup-drill.mjs";

const table = (rows, extra = {}) => ({ rows, rls: true, policies: 2, columns: 5, ...extra });
const required = () => ({ regions: table(6), settings: table(13), sample_designs: table(1), _business_releases: table(4) });

describe("backup drill comparison", () => {
  it("passes a faithful restore, including rows that moved during the dump", () => {
    const before = { ...required(), rate_limits: table(3) };
    const after = { ...required(), rate_limits: table(5) };
    expect(compare(before, after, { ...required(), rate_limits: table(4) })).toEqual([]);
  });

  it("reports lost rows, structural drift and missing tables by name only", () => {
    const before = { ...required(), orders: table(10) };
    const problems = compare(before, before, {
      ...required(), orders: table(9),
    });
    expect(problems).toEqual(["orders: row count differs"]);
    expect(compare(before, before, { ...required(), orders: table(10, { rls: false }) })).toEqual(["orders: structure differs"]);
    expect(compare(before, before, required())).toEqual(["orders: table missing"]);
  });

  it("refuses a restore that came back empty where data must exist", () => {
    const empty = { ...required(), regions: table(0) };
    expect(compare(empty, empty, empty)).toEqual(["regions: restored table is empty"]);
  });
});

describe("drill connections", () => {
  const host = "ep-example-123456.us-east-2.aws.neon.tech";
  const env = {
    SOURCE_DATABASE_URL: "postgresql://test_migrator@" + host + "/business?sslmode=require",
    EXPECTED_DATABASE_HOST: host, EXPECTED_DATABASE_NAME: "business",
  };

  it("uses the validated direct test migrator and refuses a production role or pooled host", () => {
    expect(sourceOptions(env).ssl.rejectUnauthorized).toBe(true);
    expect(() => sourceOptions({ ...env, SOURCE_DATABASE_URL: env.SOURCE_DATABASE_URL.replace("test_migrator", "prod_migrator") })).toThrow(/direct Neon/);
  });

  it("restores only into a loopback postgres instance", () => {
    expect(scratchOptions({ SCRATCH_DATABASE_URL: "postgresql://postgres@127.0.0.1:55432/postgres" }).connectionString).toContain("127.0.0.1");
    expect(() => scratchOptions({ SCRATCH_DATABASE_URL: "postgresql://postgres@" + host + "/postgres" })).toThrow(/loopback/);
    expect(() => scratchOptions({})).toThrow(/loopback/);
  });
});
