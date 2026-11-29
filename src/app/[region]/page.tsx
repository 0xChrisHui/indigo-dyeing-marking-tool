import Link from "next/link";
import { FoundationHome } from "@/features/foundation/home";
import { LegalLinks } from "@/features/storefront/links";
import { storefrontRegion } from "@/features/storefront/presentation";
import { ProductList } from "@/features/storefront/product-list";
import { regionAlternates } from "@/features/storefront/seo";

export const metadata = { alternates: regionAlternates() };

export default async function RegionHome({ params }: { params: Promise<{ region: string }> }) {
  const { context: { regionKey }, language, t } = await storefrontRegion((await params).region);
  return (
    <>
      <FoundationHome />
      <section lang={language} className="mt-8 grid gap-4">
        <h2 className="text-3xl">{t("collection")}</h2>
        <ProductList region={regionKey} />
        <Link className="w-fit underline" href={`/${regionKey}/products`}>{t("viewProducts")}</Link>
      </section>
      <LegalLinks region={regionKey} />
    </>
  );
}
