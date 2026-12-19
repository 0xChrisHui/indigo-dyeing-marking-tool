import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { getProduct } from "@/features/storefront/catalog";
import type { OrderInput } from "./input";

const slugs = { scarf: "sample-scarf", "t-shirt": "sample-t-shirt", tote: "sample-tote" } as const;
type Category = keyof typeof slugs;
type Price = { size: string; usd: number; cny?: number };
export type PriceOptions = Record<Category, Price[]>;

export async function configuredPrices(db: PoolClient): Promise<PriceOptions> {
  const { rows } = await db.query(`
    select p.category, price.size, price.usd_cents, price.cny_cents
    from products p join product_prices price on price.product_slug = p.slug
    where p.is_active and p.slug = any($1)
    order by price.size
  `, [Object.values(slugs)]);
  const configured = z.array(z.object({
    category: z.enum(["scarf", "t-shirt", "tote"]), size: z.string(),
    usd_cents: z.int().min(0).max(10_000_000), cny_cents: z.int().min(0).max(10_000_000).nullable(),
  })).parse(rows);
  return priceOptions(configured);
}

type Configured = { category: Category; size: string; usd_cents: number; cny_cents: number | null };
export function priceOptions(configured: Configured[] = []): PriceOptions {
  const options: PriceOptions = { scarf: [], "t-shirt": [], tote: [] };
  for (const category of Object.keys(slugs) as Category[]) {
    const tiers = getProduct(slugs[category])?.tiers ?? [];
    const examples = tiers.flatMap((tier) => tier.sizes.map((size) => ({ size, usd: tier.usdCents, cny: tier.cnyCents })));
    const prices = new Map<string, Price>();
    for (const row of configured.filter((price) => price.category === category)) {
      prices.set(row.size, { size: row.size, usd: row.usd_cents, cny: row.cny_cents ?? examples.find((example) => example.size === row.size)?.cny });
    }
    for (const example of examples) {
      if (!prices.has(example.size)) prices.set(example.size, example);
    }
    options[category] = [...prices.values()];
  }
  return options;
}

export async function itemPrice(db: PoolClient, input: Pick<OrderInput, "product" | "size">, fx: number) {
  const prices = await configuredPrices(db);
  const choice = prices[input.product].find((price) => price.size === input.size);
  return choice ? { usd: choice.usd, cny: choice.cny ?? Math.round(choice.usd * fx / 100) * 100 } : null;
}
