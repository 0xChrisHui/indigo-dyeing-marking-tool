import "server-only";
import { cache } from "react";
import { z } from "zod";
import type { RegionContext } from "@/lib/contracts";
import { withDatabase } from "@/lib/db/server";

const money = z.number().int().nonnegative();
const priceRow = z.object({
  size: z.string(),
  usd_cents: money,
  cny_cents: money.nullable(),
});

type PriceRow = z.infer<typeof priceRow>;

function exampleTier(size: string, usdCents: number): PriceRow {
  return { size, usd_cents: usdCents, cny_cents: null };
}

export const catalog = {
  "sample-scarf": { name: "scarf", tiers: [exampleTier("standard", 4500), exampleTier("large", 7500)] },
  "sample-t-shirt": { name: "shirt", tiers: ["S", "M", "L", "XL"].map((size) => exampleTier(size, 8500)) },
  "sample-tote": { name: "tote", tiers: [exampleTier("standard", 3800)] },
} as const;

export type ProductSlug = keyof typeof catalog;

export function findProduct(slug: string) {
  if (!Object.hasOwn(catalog, slug)) return null;
  return catalog[slug as ProductSlug];
}

const configuredTiers = cache(async (slug: string) => {
  if (!process.env.DATABASE_URL) return [];
  return withDatabase({ kind: "guest" }, async (db) => {
    const result = await db.query(
      "select size, usd_cents, cny_cents from product_prices where product_slug = $1 order by size",
      [slug],
    );
    return priceRow.array().parse(result.rows);
  });
});

export async function productPrices(slug: string, context: RegionContext) {
  const product = findProduct(slug);
  if (!product) return null;
  const configured = new Map((await configuredTiers(slug)).map((tier) => [tier.size, tier]));
  const tiers = new Map(product.tiers.map((tier) => [tier.size, tier]));
  for (const [size, tier] of configured) tiers.set(size, tier);
  const currency = context.displayCurrency;
  return {
    currency,
    fx: context.fx,
    tiers: [...tiers.values()].map(({ size, usd_cents: usdCents, cny_cents: cnyCents }) => {
      if (currency === "CNY") {
        return cnyCents === null
          ? { size, usdCents, source: "fx", amount: Math.round(usdCents * context.fx / 100) * 100 }
          : { size, usdCents, source: "configured", amount: cnyCents };
      }
      return { size, usdCents, source: "base", amount: Math.round(usdCents * context.fx) };
    }),
  };
}
