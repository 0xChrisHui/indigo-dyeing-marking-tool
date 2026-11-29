import { LegalLinks } from "@/features/storefront/links";
import { storefrontRegion } from "@/features/storefront/presentation";
import { ProductList } from "@/features/storefront/product-list";

export default async function ProductsPage({ params }: { params: Promise<{ region: string }> }) {
  const { context: { regionKey }, t, language } = await storefrontRegion((await params).region);
  return (
    <>
      <section lang={language} className="grid gap-4">
        <h1>{t("collection")}</h1>
        <p>{t("description")}</p>
        <ProductList region={regionKey} />
      </section>
      <LegalLinks region={regionKey} />
    </>
  );
}
