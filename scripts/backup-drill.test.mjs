import { describe, expect, it } from "vitest";
import { compare, pgEnvironment, scratchOptions, snapshot, sourceOptions } from "../.github/scripts/backup-drill.mjs";

const digests = { columns: "c1", constraints: "k1", indexes: "i1", policies: "p1", triggers: "t1" };
const table = (rows, extra = {}) => ({ rows, rls: true, policies: 2, columns: 5, digests, ...extra });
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

  it.each(["columns", "constraints", "indexes", "policies", "triggers"])("reports a changed %s digest by name only", (kind) => {
    const before = { ...required(), orders: table(10) };
    const changed = { ...required(), orders: table(10, { digests: { ...digests, [kind]: "different" } }) };
    expect(compare(before, before, changed)).toEqual(["orders: " + kind + " differ"]);
  });

  it("reports a source that changed structure while the dump ran", () => {
    const before = { ...required(), orders: table(10) };
    const after = { ...required(), orders: table(10, { digests: { ...digests, indexes: "later" } }) };
    expect(compare(before, after, before)).toContain("orders: indexes differ");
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

describe("libpq environment", () => {
  const remoteUrl = new URL("postgresql://ep-example-123456.us-east-2.aws.neon.tech/business");
  remoteUrl.username = "user@x";
  remoteUrl.password = "p@ss";
  const remote = { connectionString: remoteUrl.toString() };
  const local = { connectionString: "postgresql://postgres@127.0.0.1:55432/postgres" };

  it("verifies the remote certificate fully against the system roots and decodes the credentials", () => {
    const env = pgEnvironment(remote, true, {});
    expect(env).toMatchObject({ PGSSLMODE: "verify-full", PGSSLROOTCERT: "system", PGUSER: "user@x", PGPASSWORD: "p@ss", PGDATABASE: "business", PGPORT: "5432" });
  });

  it("never downgrades the remote mode, whatever the runner environment sets", () => {
    const env = pgEnvironment(remote, true, { PGSSLMODE: "disable", PGSSLROOTCERT: "/tmp/other" });
    expect(env.PGSSLMODE).toBe("verify-full");
    expect(env.PGSSLROOTCERT).toBe("system");
  });

  it("keeps the loopback scratch database without TLS and without a root certificate", () => {
    const env = pgEnvironment(local, false, { PGSSLROOTCERT: "system" });
    expect(env).toMatchObject({ PGSSLMODE: "disable", PGHOST: "127.0.0.1", PGPORT: "55432", PGUSER: "postgres" });
    expect("PGSSLROOTCERT" in env).toBe(false);
  });
});

describe("backup drill snapshot", () => {
  it("pins the same search_path before reading catalog definitions, so both sides print identical names", async () => {
    const queries = [];
    const client = { async query(sql, params) { queries.push({ sql, params }); return { rows: [] }; } };
    await snapshot(client);
    expect(queries[0].sql).toContain("set_config('search_path'");
    expect(queries[0].params).toEqual(["business_test, pg_catalog"]);
    expect(queries.length).toBe(2);
  });
});
