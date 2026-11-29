import "server-only";

import { z } from "zod";
import { productCategory, type RegionContext } from "@/lib/contracts";
import type { Database } from "@/lib/database.types";
import { withDatabase } from "@/lib/db/server";
import { calculatePrices } from "./prices";

const productRow = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  category: productCategory,
});

const priceRow = z.object({
  size: z.string().min(1),
  usd_cents: z.int().nonnegative(),
  cny_cents: z.int().nonnegative().nullable(),
});

type Tables = Database["business"]["Tables"];
type ProductRow = Pick<Tables["products"]["Row"], "slug" | "title" | "category">;
type PriceRow = Pick<Tables["product_prices"]["Row"], "size" | "usd_cents" | "cny_cents">;

export async function listProducts() {
  if (!process.env.DATABASE_URL) return [];
  return withDatabase({ kind: "guest" }, async (db) => {
    const { rows } = await db.query<ProductRow>(
      "select slug, title, category from products where is_active order by category, slug",
    );
    return z.array(productRow).parse(rows);
  });
}

export async function readProduct(slug: string, context: RegionContext) {
  if (!process.env.DATABASE_URL) return null;
  return withDatabase({ kind: "guest" }, async (db) => {
    const products = await db.query<ProductRow>(
      "select slug, title, category from products where slug = $1 and is_active", [slug],
    );
    if (!products.rows[0]) return null;

    const prices = await db.query<PriceRow>(
      "select size, usd_cents, cny_cents from product_prices where product_slug = $1 order by usd_cents, size", [slug],
    );
    const product = productRow.parse(products.rows[0]);
    const tiers = z.array(priceRow).parse(prices.rows);
    let fx = context.fx;
    if (context.regionKey === "cn") {
      const rate = await db.query<{ value: unknown }>(
        "select value from settings where setting_key = 'usd_to_cny'",
      );
      if (rate.rows[0]) fx = z.number().positive().parse(rate.rows[0].value);
    }
    return { product, prices: calculatePrices(tiers, { ...context, fx }) };
  });
}
