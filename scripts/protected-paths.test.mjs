import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const patterns = readFileSync(new URL("../.github/protected-paths.txt", import.meta.url), "utf8")
  .split(/\r?\n/).filter(Boolean).map((line) => new RegExp(line));
const protectedPath = (path) => patterns.some((pattern) => pattern.test(path));

describe("protected paths for the production launch", () => {
  it.each([
    "src/app/api/jobs/cron/route.ts",
    "src/app/api/jobs/run/route.ts",
    "src/app/api/health/route.ts",
    "env.manifest.json",
    "vercel.json",
    ".github/workflows/migrate-production.yml",
    ".github/scripts/migrate-schema.mjs",
    "supabase/production-seed.sql",
    "src/lib/environment.ts",
    "scripts/check-stage0.mjs",
  ])("keeps %s protected", (path) => {
    expect(protectedPath(path)).toBe(true);
  });

  it("does not turn ordinary module code into protected paths", () => {
    expect(protectedPath("src/features/storefront/page.tsx")).toBe(false);
    expect(protectedPath("docs/g2-production-runbook.md")).toBe(false);
  });
});
