import type { ProductMetadataReader } from "@/lib/contracts";
import { getRegionContext } from "@/lib/regions";
import { storefrontCopy } from "./copy";

const exampleCategories = {
  "sample-scarf": "scarf",
  "sample-t-shirt": "t-shirt",
  "sample-tote": "tote",
} as const;

export function exampleCategory(slug: string) {
  return Object.entries(exampleCategories).find(([key]) => key === slug)?.[1];
}

export const productMetadata: ProductMetadataReader = async (slug, region) => {
  const category = exampleCategory(slug);
  if (!category) return null;
  const copy = await storefrontCopy(getRegionContext(region).locale);
  return { title: copy.categories[category], description: copy.concept };
};
