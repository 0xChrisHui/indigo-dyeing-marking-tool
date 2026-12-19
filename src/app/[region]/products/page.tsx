import { LegalLinks } from "@/features/storefront/links";
import { storefrontRegion } from "@/features/storefront/presentation";
import { ProductList } from "@/features/storefront/product-list";
import { pageMetadata } from "@/features/storefront/page-metadata";
import { RegionGallery } from "@/features/storefront/region-gallery";

type Props = { params: Promise<{ region: string }> };

export async function generateMetadata({ params }: Props) {
  return pageMetadata((await params).region, { title: "collection" });
}

export default async function ProductsPage({ params }: Props) {
  const { context, t, attrs } = await storefrontRegion((await params).region);
  const { regionKey } = context;
  return (
    <>
      <div className="grid gap-6">
        <h1 {...attrs}>{t("collection")}</h1>
        <RegionGallery context={context} />
        <div {...attrs} className="grid gap-4">
          <p>{t("description")}</p>
          <ProductList region={regionKey} />
        </div>
      </div>
      <LegalLinks region={regionKey} />
    </>
  );
}
