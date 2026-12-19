import { describe, expect, it } from "vitest";
import { remoteConnection } from "../.github/scripts/migrate-schema.mjs";

const host = "ep-example-123456.us-east-2.aws.neon.tech";
const base = (role) => ({
  SCHEMA_DATABASE_URL: "postgresql://" + role + "@" + host + "/business?sslmode=require",
  EXPECTED_DATABASE_HOST: host,
  EXPECTED_DATABASE_NAME: "business",
});

describe("remoteConnection", () => {
  it("accepts the direct test migrator for the test target and the direct prod migrator for production", () => {
    expect(remoteConnection("test", "test", base("test_migrator")).ssl.rejectUnauthorized).toBe(true);
    const options = remoteConnection("production", "prod", base("prod_migrator"));
    expect(options.ssl.rejectUnauthorized).toBe(true);
    expect(options.connectionString).not.toContain("sslmode");
  });

  it("never lets a test credential reach production or a production credential reach test", () => {
    expect(() => remoteConnection("production", "prod", base("test_migrator"))).toThrow(/direct Neon/);
    expect(() => remoteConnection("test", "test", base("prod_migrator"))).toThrow(/direct Neon/);
  });

  it("rejects mismatched target and scope, local scopes and unknown targets", () => {
    expect(() => remoteConnection("production", "test", base("prod_migrator"))).toThrow(/direct Neon/);
    expect(() => remoteConnection("test", "prod", base("prod_migrator"))).toThrow(/direct Neon/);
    expect(() => remoteConnection("staging", "prod", base("prod_migrator"))).toThrow(/direct Neon/);
  });

  it.each([
    ["a pooled host", { SCHEMA_DATABASE_URL: "postgresql://prod_migrator@ep-example-123456-pooler.us-east-2.aws.neon.tech/business?sslmode=require", EXPECTED_DATABASE_HOST: "ep-example-123456-pooler.us-east-2.aws.neon.tech" }],
    ["a different expected host", { EXPECTED_DATABASE_HOST: "ep-other-654321.us-east-2.aws.neon.tech" }],
    ["a different database", { EXPECTED_DATABASE_NAME: "other" }],
    ["a missing expected host", { EXPECTED_DATABASE_HOST: undefined }],
    ["a non-Neon host", { SCHEMA_DATABASE_URL: "postgresql://prod_migrator@db.example.test/business?sslmode=require", EXPECTED_DATABASE_HOST: "db.example.test" }],
    ["no TLS", { SCHEMA_DATABASE_URL: "postgresql://prod_migrator@" + host + "/business?sslmode=disable" }],
    ["an unexpected option", { SCHEMA_DATABASE_URL: "postgresql://prod_migrator@" + host + "/business?sslmode=require&options=-csearch_path%3Dpublic" }],
    ["a custom port", { SCHEMA_DATABASE_URL: "postgresql://prod_migrator@" + host + ":6543/business?sslmode=require" }],
  ])("rejects %s without echoing the connection values", (_name, change) => {
    let message = "";
    try {
      remoteConnection("production", "prod", { ...base("prod_migrator"), ...change });
    } catch (error) {
      message = error.message;
    }
    expect(message).toMatch(/direct Neon/);
    expect(message).not.toContain(host);
    expect(message).not.toContain("business");
  });

  it("does not accept an unreadable connection and keeps the message generic", () => {
    expect(() => remoteConnection("production", "prod", {})).toThrow(/Configure the expected direct Neon/);
  });
});
