import type { Locale, RegionKey } from "../src/lib/contracts";
import defaults from "./site.json" with { type: "json" };

type CategoryName = "scarf" | "shirt" | "bag";
type TierName = "standard" | "large";
type Amounts = { usdCents: number; cnyCents?: number };
type Tier = Amounts & { sizes: readonly string[] };
type Region = {
  label?: string;
  useMerchantCategoryLabels?: boolean;
  prices?: Partial<Record<CategoryName, Partial<Record<TierName, Partial<Amounts>>>>>;
};

const site: {
  merchantName: string;
  categories: readonly { id: string; label: string }[];
  prices: Record<CategoryName, Record<TierName, Tier>>;
  regions: Partial<Record<RegionKey, Region>>;
  sellingPoints: Partial<Record<RegionKey, readonly string[]>>;
  copy: Partial<Record<RegionKey, { heroDescription: string }>>;
} = defaults;

export function getLandingCopy(region: RegionKey) {
  const copy = site.copy[region];
  if (copy) return { title: site.merchantName, description: copy.heroDescription, sellingPoints: site.sellingPoints[region] ?? [] };
}

export function getRegionLabel(region: RegionKey, locale: Locale = "en") {
  return locale === "en" ? site.regions[region]?.label : undefined;
}

export function getCategoryLabel(category: CategoryName, region: RegionKey) {
  if (site.regions[region]?.useMerchantCategoryLabels) return site.categories.find(({ id }) => id === category)?.label;
}

export function getCatalogTiers(category: CategoryName, region?: RegionKey): readonly [Tier, Tier] {
  const overrides = region === undefined ? undefined : site.regions[region]?.prices?.[category];
  const tiers = site.prices[category];
  return [{ ...tiers.standard, ...overrides?.standard }, { ...tiers.large, ...overrides?.large }];
}
