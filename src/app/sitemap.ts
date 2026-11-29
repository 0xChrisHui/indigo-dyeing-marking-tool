import type { MetadataRoute } from "next";
import { regionKey, type RegionKey } from "@/lib/contracts";
import { indexedInfoRegions, regionalAlternates, siteOrigin } from "@/features/seo-geo/metadata";
import { products } from "@/features/storefront/catalog";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteOrigin();

  function entries(suffix: string, regions: readonly RegionKey[]): MetadataRoute.Sitemap {
    const languages = regionalAlternates(origin, suffix, regions);
    return regions.map((region) => ({
      url: origin + "/" + region + suffix,
      alternates: { languages },
    }));
  }

  return [
    ...entries("", regionKey.options),
    ...products.flatMap(({ slug }) => entries("/products/" + slug, regionKey.options)),
    ...entries("/about", indexedInfoRegions),
    ...entries("/how-it-works", indexedInfoRegions),
  ];
}
