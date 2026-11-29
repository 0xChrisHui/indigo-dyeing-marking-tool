import type { ProductMetadataReader } from "@/lib/contracts";
import { getRegionContext } from "@/lib/regions";
import { findProduct } from "./catalog";
import { storefrontTranslations } from "./context";

export const productMetadata: ProductMetadataReader = async (slug, region) => {
  const product = findProduct(slug);
  if (!product) return null;
  const t = await storefrontTranslations(getRegionContext(region).locale);
  return { title: t(product.name), description: t(product.name + "Description") };
};
