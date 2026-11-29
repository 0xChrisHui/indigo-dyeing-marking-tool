import { afterEach, expect, it, vi } from "vitest";
import { getRegionContext } from "@/lib/regions";
import { productPrices } from "./catalog";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/server", () => ({
  withDatabase: async (_actor: unknown, operation: (db: { query: typeof query }) => unknown) => operation({ query }),
}));

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

it("rounds the FX fallback to whole yuan and keeps the explicit CNY amount in cents", async () => {
  vi.stubEnv("DATABASE_URL", "fixture");
  query.mockResolvedValue({ rows: [
    { size: "large", usd_cents: 7500, cny_cents: 29975 },
    { size: "standard", usd_cents: 4500, cny_cents: null },
  ] });
  await expect(productPrices("sample-scarf", getRegionContext("cn"))).resolves.toEqual({
    currency: "CNY",
    fx: 6.7,
    tiers: [
      { size: "standard", usdCents: 4500, source: "fx", amount: 30200 },
      { size: "large", usdCents: 7500, source: "configured", amount: 29975 },
    ],
  });
});

it("displays all three concept products without a database and rejects unknown slugs", async () => {
  vi.stubEnv("DATABASE_URL", "");
  const context = getRegionContext("us");
  for (const [slug, amounts] of [
    ["sample-scarf", [4500, 7500]],
    ["sample-t-shirt", [8500, 8500, 8500, 8500]],
    ["sample-tote", [3800]],
  ] as const) {
    const result = await productPrices(slug, context);
    expect(result?.tiers.map(({ amount }) => amount)).toEqual(amounts);
  }
  await expect(productPrices("constructor", context)).resolves.toBeNull();
});
