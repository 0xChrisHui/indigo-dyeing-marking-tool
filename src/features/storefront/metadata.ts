import type { ProductMetadataReader } from "@/lib/contracts";

export const productMetadata: ProductMetadataReader = async (slug, region) => {
  if (slug !== "sample-scarf") return null;
  return region === "cn"
    ? { title: "示例 · 蓝染方巾", description: "手工蓝染面料示例。" }
    : { title: "Example · Indigo scarf", description: "An example of hand-dyed indigo textile." };
};
