import type { ProductMetadataReader } from "@/lib/contracts";
import { getRegionContext } from "@/lib/regions";
import { getProduct, productLabel } from "./catalog";
import { storefrontCopy } from "./copy";

export const productMetadata: ProductMetadataReader = async (slug, region) => {
  const product = getProduct(slug);
  if (!product) return null;
  const { t } = storefrontCopy(getRegionContext(region).locale);
  return { title: t("samplePrice") + " · " + productLabel(product.name, region, t(product.name)), description: t("description") };
};
