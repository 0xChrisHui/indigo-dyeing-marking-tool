import type { PoolClient } from "pg";
import { expect, it, vi } from "vitest";
import { shippingQuote } from "./shipping";

vi.mock("server-only", () => ({}));

const input = { region: "us", country: "US", category: "tote", quantity: 2 } as const;
const now = new Date("2026-01-05T00:00:00Z");

it.each([
  { grams: 300, rate: 1004, expected: { domesticLeg: 179, internationalLeg: 603, total: 782 } },
  { grams: 250, rate: 1800, expected: { domesticLeg: 149, internationalLeg: 900, total: 1049 } },
])("rounds the sum once for $grams gram items at $rate cents per kilogram", async ({ grams, rate, expected }) => {
  const db = { query: vi.fn().mockResolvedValue({ rows: [{
    grams, rate, settings: {
      usd_to_cny: 6.7, international_domestic_cny_cents_per_kg: 2000, minimum_billable_weight_grams: 500,
    },
  }] }) } as unknown as PoolClient;
  await expect(shippingQuote(db, input, now)).resolves.toMatchObject(expected);
});
