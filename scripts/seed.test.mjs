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

import { checkProductionSeed, productionSeedTables, productionSettingKeys, seedSource } from "../.github/scripts/migrate-schema.mjs";

const productionSeed = readFileSync(new URL("../supabase/production-seed.sql", import.meta.url), "utf8");

describe("supabase/production-seed.sql", () => {
  it("passes the literal-only check and the production allowlist", () => {
    expect(checkProductionSeed(productionSeed)).toBe(true);
  });

  it("fills only reference tables and approved settings, never products, prices, weights, rates or samples", () => {
    const tables = [...productionSeed.matchAll(/insert into ([a-z_]+)/g)].map((match) => match[1]);
    expect(new Set(tables)).toEqual(new Set(productionSeedTables));
    for (const excluded of ["products", "product_prices", "product_weights", "shipping_rates", "sample_designs"]) {
      expect(productionSeed).not.toContain(excluded);
    }
    const keys = [...productionSeed.split("insert into settings")[1].matchAll(/\('([a-z_-]+)',/g)].map((match) => match[1]);
    expect([...keys].sort()).toEqual([...productionSettingKeys].sort());
    for (const testOnly of ["rice_demo_amount", "rice_per_cny", "quota_", "daily_preview_limit", "fixture", "example"]) {
      expect(productionSeed.toLowerCase()).not.toContain(testOnly);
    }
  });

  it("carries the production sentinel as a JSON string, and the example seed never does", () => {
    expect(productionSeed).toContain("('deployment_scope','\"production\"')");
    expect(seed).not.toContain("deployment_scope");
    expect(productionSettingKeys).toContain("deployment_scope");
  });

  it("matches the example seed for every row it shares, so the two cannot drift", () => {
    const rows = (text) => new Set(text.match(/\('[A-Za-z_]+','[A-Za-z0-9_.]+'(?:,'?[A-Za-z0-9.]+'?)?\)/g));
    for (const row of rows(productionSeed)) expect(rows(seed).has(row)).toBe(true);
  });
});

describe("checkProductionSeed", () => {
  it.each([
    ["a product", "insert into products (slug, title, category, is_active) values ('a','b','c',true) on conflict do nothing;"],
    ["a price", "insert into product_prices (product_slug, size, usd_cents, cny_cents) values ('a','b',1,2) on conflict do nothing;"],
    ["a shipping rate", "insert into shipping_rates (country_code, region_key, cents_per_kg, currency) values ('US','us',1,'USD') on conflict do nothing;"],
    ["a sample design", "insert into sample_designs (sample_id) values ('x') on conflict do nothing;"],
    ["a test-only setting", "insert into settings (setting_key, value) values ('rice_demo_amount','10') on conflict do nothing;"],
    ["a quota setting", "insert into settings (setting_key, value) values ('quota_llm','{}') on conflict do nothing;"],
    ["an excluded table after allowed rows", "insert into regions (region_key) values ('x') on conflict do nothing;\ninsert into products (slug) values ('a') on conflict do nothing;"],
    ["a non-literal statement", "delete from regions;"],
    ["an empty file", "-- nothing"],
  ])("rejects %s", (_name, source) => {
    expect(() => checkProductionSeed(source)).toThrow();
  });
});

describe("seedSource", () => {
  it("never reads seed.sql for production and reads the head release's production baseline", () => {
    const asked = [];
    const result = seedSource("production", { first: "f".repeat(40), head: "a".repeat(40) }, (spec) => { asked.push(spec); return "x"; });
    expect(asked).toEqual(["a".repeat(40) + ":supabase/production-seed.sql"]);
    expect(result).toEqual({ seed: undefined, productionSeed: "x" });
  });

  it("keeps the example seed of the first release for the test and local targets and ignores the production file", () => {
    for (const target of ["test", "local"]) {
      const asked = [];
      const result = seedSource(target, { first: "f".repeat(40), head: "a".repeat(40) }, (spec) => { asked.push(spec); return "x"; });
      expect(asked).toEqual(["f".repeat(40) + ":supabase/seed.sql"]);
      expect(result).toEqual({ seed: "x", productionSeed: undefined });
    }
  });
});
