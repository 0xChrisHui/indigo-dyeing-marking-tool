import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkMode, selectMode } from "./stage0-environment.mjs";

const production = { required: ["TARGET_KIND", "DATABASE_URL", "CRON_SECRET"], optional: ["SEMI_FRONTEND_URL"], forbidden: ["STRIPE_SECRET_KEY", "ALLOW_MAINNET"] };
const manifest = { modes: { production, "mock-worker": { required: ["TARGET_KIND"], optional: [], forbidden: ["CRON_SECRET"] } } };
const complete = { TARGET_KIND: "production", DATABASE_URL: "x", CRON_SECRET: "y" };

describe("check-stage0 environment", () => {
  it("selects the mode the way it did before, and production only from VERCEL_ENV", () => {
    expect(selectMode({ VERCEL_ENV: "production" }, false)).toBe("production");
    expect(selectMode({ VERCEL_ENV: "preview", TARGET_KIND: "manual-test" }, false)).toBe("manual-test");
    expect(selectMode({ VERCEL_ENV: "preview", TARGET_KIND: "test" }, false)).toBe("preview");
    expect(selectMode({}, false)).toBe("mock-worker");
    expect(selectMode({ VERCEL_ENV: "production" }, true)).toBe("mock-worker");
  });

  it("accepts a complete production environment instead of failing unconditionally", () => {
    expect(checkMode(manifest, complete, "production")).toEqual({ missing: [], unexpected: [], wrong: [] });
  });

  it("reports missing required names and set forbidden names, never values", () => {
    const result = checkMode(manifest, { TARGET_KIND: "production", STRIPE_SECRET_KEY: "secret-value", ALLOW_MAINNET: "true" }, "production");
    expect(result.missing).toEqual(["DATABASE_URL", "CRON_SECRET"]);
    expect(result.unexpected).toEqual(["STRIPE_SECRET_KEY", "ALLOW_MAINNET"]);
    expect(JSON.stringify(result)).not.toContain("secret-value");
  });

  it("requires production to carry TARGET_KIND=production", () => {
    expect(checkMode(manifest, { ...complete, TARGET_KIND: "test" }, "production").wrong).toEqual(["TARGET_KIND"]);
  });

  it("keeps the non-production rules unchanged", () => {
    expect(checkMode(manifest, { TARGET_KIND: "mock-worker" }, "mock-worker")).toEqual({ missing: [], unexpected: [], wrong: [] });
    expect(checkMode(manifest, { TARGET_KIND: "mock-worker", CRON_SECRET: "y" }, "mock-worker").unexpected).toEqual(["CRON_SECRET"]);
    expect(checkMode(manifest, {}, "mock-worker").missing).toEqual(["TARGET_KIND"]);
  });

  it("works against the real manifest for the CI mode", () => {
    const real = JSON.parse(readFileSync(new URL("../env.manifest.json", import.meta.url), "utf8"));
    expect(checkMode(real, { TARGET_KIND: "mock-worker" }, "mock-worker").missing).toEqual([]);
  });
});
