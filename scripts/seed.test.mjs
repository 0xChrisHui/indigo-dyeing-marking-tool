import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkSeed } from "../.github/scripts/migrate-schema.mjs";

const seed = readFileSync(new URL("../supabase/seed.sql", import.meta.url), "utf8");

describe("supabase/seed.sql", () => {
  it("passes the literal-only check the trusted migrator and the slot builder apply", () => {
    expect(checkSeed(seed)).toBe(true);
  });

  // Plan 4.7 lets the staff change the DEMO Rice amount and 12.1 fixes its default at 10. The settings table only grants
  // UPDATE to the runtime role, so the row must exist or an update would touch nothing.
  it("initialises the DEMO Rice amount at 10 exactly once", () => {
    expect(seed.match(/\('rice_demo_amount','10'\)/g)).toHaveLength(1);
    expect(seed).toMatch(/insert into settings \(setting_key, value\) values[\s\S]*'rice_demo_amount'[\s\S]*on conflict do nothing/);
  });

  it("keeps the other Rice setting", () => {
    expect(seed).toContain("('rice_per_cny','10')");
  });
});
