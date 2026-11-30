import type { PoolClient } from "pg";
import { expect, it, vi } from "vitest";
import { shippingQuote } from "./shipping";

vi.mock("server-only", () => ({}));

const input = { region: "us", country: "US", category: "tote", quantity: 2 } as const;
const now = new Date("2026-01-05T00:00:00Z");

it.each([
  { grams: 300, rate: 1004, fx: 6.7, domesticRate: 2000, expected: { domesticLeg: 179, internationalLeg: 603, total: 782 } },
  { grams: 250, rate: 1800, fx: 6.7, domesticRate: 2000, expected: { domesticLeg: 149, internationalLeg: 900, total: 1049 } },
  { grams: 250, rate: 1001, fx: 8.002, domesticRate: 24006, expected: { domesticLeg: 1500, internationalLeg: 501, total: 2001 } },
])("rounds the sum once for $grams gram items at $rate cents per kilogram", async ({ grams, rate, fx, domesticRate, expected }) => {
  const db = { query: vi.fn().mockResolvedValue({ rows: [{
    grams, rate, settings: {
      usd_to_cny: fx, international_domestic_cny_cents_per_kg: domesticRate, minimum_billable_weight_grams: 500,
    },
  }] }) } as unknown as PoolClient;
  await expect(shippingQuote(db, input, now)).resolves.toMatchObject(expected);
});
