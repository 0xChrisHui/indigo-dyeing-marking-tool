import Link from "next/link";
import { Button } from "@/components/ui/button";
import { FoundationHome } from "@/features/foundation/home";
import { galleryCopy } from "@/features/storefront/copy";
import { LegalLinks } from "@/features/storefront/links";
import { storefrontRegion } from "@/features/storefront/presentation";
import { ProductList } from "@/features/storefront/product-list";
import { RegionGallery } from "@/features/storefront/region-gallery";
import { regionAlternates } from "@/features/storefront/seo";

export const metadata = { alternates: regionAlternates() };

export default async function RegionHome({ params }: { params: Promise<{ region: string }> }) {
  const { context, language, t } = await storefrontRegion((await params).region);
  const { locale, regionKey } = context;
  return (
    <>
      <FoundationHome />
      <div className="my-6" lang={locale}>
        <Button asChild>
          <Link href={`/${regionKey}/customize`} prefetch={false}>{galleryCopy(locale)("galleryCustomize")}</Link>
        </Button>
      </div>
      <RegionGallery context={context} />
      <section lang={language} className="mt-8 grid gap-4">
        <h2 className="text-3xl">{t("collection")}</h2>
        <ProductList region={regionKey} />
        <Link className="w-fit underline" href={`/${regionKey}/products`}>{t("viewProducts")}</Link>
      </section>
      <LegalLinks region={regionKey} />
    </>
  );
}
