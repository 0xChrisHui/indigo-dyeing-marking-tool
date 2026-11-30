import { LegalLinks } from "@/features/storefront/links";
import { storefrontRegion } from "@/features/storefront/presentation";
import { ProductList } from "@/features/storefront/product-list";
import { RegionGallery } from "@/features/storefront/region-gallery";

export default async function ProductsPage({ params }: { params: Promise<{ region: string }> }) {
  const { context, t, language } = await storefrontRegion((await params).region);
  const { regionKey } = context;
  return (
    <>
      <div className="grid gap-6">
        <h1 lang={language}>{t("collection")}</h1>
        <RegionGallery context={context} />
        <div lang={language} className="grid gap-4">
          <p>{t("description")}</p>
          <ProductList region={regionKey} />
        </div>
      </div>
      <LegalLinks region={regionKey} />
    </>
  );
}
