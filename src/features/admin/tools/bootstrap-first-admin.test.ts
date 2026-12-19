import { expect, test, vi } from "vitest";
import { bindFirstAdmin, connectionOptions } from "./bootstrap-first-admin";

const issuer = "https://issuer.example.test";
const eventId = "10000000-0000-4000-8000-000000000001";
const profileId = "10000000-0000-4000-8000-000000000002";
const input = { eventId, subject: "semi-subject-fixture" };

function database() {
  const query = vi.fn<(sql: string, params?: unknown[]) => Promise<{
    rows: Record<string, unknown>[];
    rowCount: number;
  }>>(async () => ({ rows: [], rowCount: 0 }));
  query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
  query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
  query.mockResolvedValueOnce({ rows: [{ role: "test_migrator", schema: "business_test" }], rowCount: 1 });
  query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
  return { query };
}

test("binds the confirmed subject and records the source event in the same transaction", async () => {
  const db = database();
  db.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
  db.query.mockResolvedValueOnce({ rows: [{ ok: true }], rowCount: 1 });
  db.query.mockResolvedValueOnce({ rows: [{ id: profileId }], rowCount: 1 });

  await bindFirstAdmin(db, issuer, input);

  expect(db.query).toHaveBeenCalledWith(expect.stringContaining("kind = 'semi_unregistered_subject'"), [eventId, input.subject]);
  expect(db.query).toHaveBeenCalledWith(expect.stringContaining("insert into profile_identities"), [profileId, issuer, input.subject]);
  expect(db.query).toHaveBeenCalledWith(expect.stringContaining("'semi_first_admin_bound'"), [profileId, eventId]);
  expect(db.query).toHaveBeenLastCalledWith("commit");
});

test("refuses a second administrator or an identity that was already registered", async () => {
  const db = database();
  db.query.mockResolvedValueOnce({ rows: [{ found: true }], rowCount: 1 });

  await expect(bindFirstAdmin(db, issuer, input)).rejects.toThrow("already exists");
  expect(db.query).not.toHaveBeenCalledWith(expect.stringContaining("insert into profiles"));
  expect(db.query).toHaveBeenLastCalledWith("rollback");
});

test("refuses a confirmation without a matching recent real login", async () => {
  const db = database();

  await expect(bindFirstAdmin(db, issuer, input)).rejects.toThrow("missing or expired");
  expect(db.query).not.toHaveBeenCalledWith(expect.stringContaining("insert into profiles"));
  expect(db.query).toHaveBeenLastCalledWith("rollback");
});

test("rolls back the profile if inserting its identity fails", async () => {
  const db = database();
  db.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
  db.query.mockResolvedValueOnce({ rows: [{ ok: true }], rowCount: 1 });
  db.query.mockResolvedValueOnce({ rows: [{ id: profileId }], rowCount: 1 });
  db.query.mockRejectedValueOnce(new Error("identity insert failed"));

  await expect(bindFirstAdmin(db, issuer, input)).rejects.toThrow("identity insert failed");
  expect(db.query).toHaveBeenLastCalledWith("rollback");
});

test("requires the configured direct test endpoint and rejects a production migrator", () => {
  const host = "example.us-east-1.aws.neon.tech";
  const env = {
    EXPECTED_DATABASE_HOST: host,
    EXPECTED_DATABASE_NAME: "business",
    TEST_MIGRATOR_DATABASE_URL: "postgresql://test_migrator@" + host + "/business?sslmode=require",
  };

  expect(connectionOptions(env).ssl.rejectUnauthorized).toBe(true);
  expect(() => connectionOptions({ ...env, EXPECTED_DATABASE_HOST: "different.us-east-1.aws.neon.tech" })).toThrow("direct Neon");
  expect(() => connectionOptions({
    ...env, TEST_MIGRATOR_DATABASE_URL: env.TEST_MIGRATOR_DATABASE_URL.replace("test_migrator", "prod_migrator"),
  })).toThrow("direct Neon");
});

test("binds in the production schema only through the production migrator", async () => {
  const query = vi.fn<(sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number }>>(
    async () => ({ rows: [], rowCount: 0 }));
  query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
  query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
  query.mockResolvedValueOnce({ rows: [{ role: "prod_migrator", schema: "business_prod" }], rowCount: 1 });
  query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
  query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
  query.mockResolvedValueOnce({ rows: [{ ok: true }], rowCount: 1 });
  query.mockResolvedValueOnce({ rows: [{ id: profileId }], rowCount: 1 });

  await bindFirstAdmin({ query }, issuer, input, "production");

  expect(query).toHaveBeenCalledWith(expect.stringContaining("search_path to business_prod, pg_catalog"));
  expect(query).not.toHaveBeenCalledWith(expect.stringContaining("business_test"));
  expect(query).toHaveBeenLastCalledWith("commit");
});

test("refuses production binding when the session is the test role or schema", async () => {
  const query = vi.fn<(sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number }>>(
    async () => ({ rows: [], rowCount: 0 }));
  query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
  query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
  query.mockResolvedValueOnce({ rows: [{ role: "test_migrator", schema: "business_test" }], rowCount: 1 });

  await expect(bindFirstAdmin({ query }, issuer, input, "production")).rejects.toThrow("production schema");
  expect(query).not.toHaveBeenCalledWith(expect.stringContaining("insert into profiles"));
  expect(query).toHaveBeenLastCalledWith("rollback");
});

test("production connection needs its own variables, the prod migrator and a direct endpoint", () => {
  const host = "example.us-east-1.aws.neon.tech";
  const env = {
    PRODUCTION_DATABASE_HOST: host,
    PRODUCTION_DATABASE_NAME: "business",
    PROD_MIGRATOR_DATABASE_URL: "postgresql://prod_migrator@" + host + "/business?sslmode=require",
  };

  expect(connectionOptions(env, "production").ssl.rejectUnauthorized).toBe(true);
  // The test variables never satisfy the production target, and the reverse.
  expect(() => connectionOptions({
    EXPECTED_DATABASE_HOST: host, EXPECTED_DATABASE_NAME: "business",
    TEST_MIGRATOR_DATABASE_URL: "postgresql://test_migrator@" + host + "/business?sslmode=require",
  }, "production")).toThrow("prod_migrator");
  expect(() => connectionOptions(env, "test")).toThrow("test_migrator");
  expect(() => connectionOptions({
    ...env, PROD_MIGRATOR_DATABASE_URL: env.PROD_MIGRATOR_DATABASE_URL.replace("prod_migrator", "test_migrator"),
  }, "production")).toThrow("prod_migrator");
  expect(() => connectionOptions({
    ...env, PROD_MIGRATOR_DATABASE_URL: env.PROD_MIGRATOR_DATABASE_URL.replace("example.", "example-pooler."),
    PRODUCTION_DATABASE_HOST: "example-pooler.us-east-1.aws.neon.tech",
  }, "production")).toThrow("direct Neon");
});
