import { getCatalogTiers, getCategoryLabel } from "../../../config/site";
import type { RegionContext, RegionKey } from "@/lib/contracts";

type Price = { usdCents: number; cnyCents?: number };
type PriceTier = Price & { sizes: readonly string[] };
type Product = { slug: string; name: "scarf" | "shirt" | "bag"; tiers: readonly PriceTier[] };

export const products: readonly Product[] = [
  { slug: "sample-scarf", name: "scarf", tiers: getCatalogTiers("scarf") },
  { slug: "sample-t-shirt", name: "shirt", tiers: getCatalogTiers("shirt") },
  { slug: "sample-tote", name: "bag", tiers: getCatalogTiers("bag") },
];

export function getProduct(slug: string) {
  return products.find((product) => product.slug === slug);
}

export function productLabel(name: Product["name"], region: RegionKey, translated: string) {
  return getCategoryLabel(name, region) ?? translated;
}

export function priceForRegion({ usdCents, cnyCents }: Price, { regionKey, displayCurrency, fx }: RegionContext) {
  if (regionKey === "cn" && cnyCents !== undefined) {
    return { usdCents, source: "configured", amount: cnyCents } as const;
  }
  if (displayCurrency === "USD") return { usdCents, source: "base", amount: usdCents } as const;
  const converted = usdCents * fx;
  const amount = regionKey === "cn" ? Math.round(converted / 100) * 100 : Math.round(converted);
  return { usdCents, source: "fx", amount } as const;
}

export function productPrices(product: Product, context: RegionContext) {
  return {
    currency: context.displayCurrency,
    fx: context.fx,
    tiers: getCatalogTiers(product.name, context.regionKey).map(({ sizes, ...price }) => ({ sizes, ...priceForRegion(price, context) })),
  };
}
