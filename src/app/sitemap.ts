import type { MetadataRoute } from "next";
import type { RegionKey } from "@/lib/contracts";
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

  // Spanish and Arabic regions serve English copy until their back translations are approved (plan 4.8), so none of
  // their pages are listed, and no listed page names them as an alternate.
  return [
    ...entries("", indexedInfoRegions),
    ...products.flatMap(({ slug }) => entries("/products/" + slug, indexedInfoRegions)),
    ...entries("/about", indexedInfoRegions),
    ...entries("/how-it-works", indexedInfoRegions),
  ];
}
