import type { RegionContext } from "@/lib/contracts";

type PriceTier = { sizes: readonly string[]; usdCents: number; cnyCents?: number };
type Product = { slug: string; name: "scarf" | "shirt" | "bag"; tiers: readonly PriceTier[] };

export const products: readonly Product[] = [
  {
    slug: "sample-scarf", name: "scarf",
    tiers: [
      { sizes: ["55 × 55 cm"], usdCents: 4000 },
      { sizes: ["70 × 70 cm"], usdCents: 4500, cnyCents: 29900 },
    ],
  },
  {
    slug: "sample-t-shirt", name: "shirt",
    tiers: [{ sizes: ["S", "M"], usdCents: 4800 }, { sizes: ["L", "XL"], usdCents: 5200 }],
  },
  {
    slug: "sample-tote", name: "bag",
    tiers: [{ sizes: ["35 × 40 cm"], usdCents: 3500 }, { sizes: ["40 × 45 cm"], usdCents: 4000 }],
  },
];

export function getProduct(slug: string) {
  return products.find((product) => product.slug === slug);
}

export function productPrices(product: Product, { regionKey, displayCurrency: currency, fx }: RegionContext) {
  return {
    currency,
    fx,
    tiers: product.tiers.map(({ sizes, usdCents, cnyCents }) => {
      if (regionKey === "cn" && cnyCents !== undefined) {
        return { sizes, usdCents, source: "configured", amount: cnyCents } as const;
      }
      if (currency === "USD") return { sizes, usdCents, source: "base", amount: usdCents } as const;
      const converted = usdCents * fx;
      const amount = regionKey === "cn" ? Math.round(converted / 100) * 100 : Math.round(converted);
      return { sizes, usdCents, source: "fx", amount } as const;
    }),
  };
}
