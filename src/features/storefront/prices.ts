import type { RegionContext } from "@/lib/contracts";

type PriceRow = { size: string; usd_cents: number; cny_cents: number | null };

export function calculatePrices(rows: readonly PriceRow[], { regionKey, displayCurrency, fx }: RegionContext) {
  return {
    currency: displayCurrency,
    fx,
    tiers: rows.map(({ size, usd_cents: usdCents, cny_cents: cnyCents }) => {
      if (regionKey === "cn") {
        return {
          size,
          usdCents,
          amount: cnyCents ?? Math.round(usdCents * fx / 100) * 100,
          source: cnyCents === null ? "fx" : "configured",
        };
      }
      return { size, usdCents, amount: Math.round(usdCents * fx), source: displayCurrency === "USD" ? "base" : "fx" };
    }),
  };
}
