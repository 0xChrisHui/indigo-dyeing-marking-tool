import Link from "next/link";
import { FoundationHome } from "@/features/foundation/home";
import { LegalLinks } from "@/features/storefront/links";
import { Playground } from "@/features/storefront/playground";
import { storefrontRegion } from "@/features/storefront/presentation";
import { ProductList } from "@/features/storefront/product-list";
import { RegionGallery } from "@/features/storefront/region-gallery";
import { homeMetadata } from "@/features/storefront/page-metadata";

export async function generateMetadata({ params }: { params: Promise<{ region: string }> }) {
  return homeMetadata((await params).region);
}

export default async function RegionHome({ params }: { params: Promise<{ region: string }> }) {
  const { context, attrs, t } = await storefrontRegion((await params).region);
  const { regionKey } = context;
  return (
    <>
      <FoundationHome region={regionKey} />
      <Playground context={context} />
      <RegionGallery context={context} variant="showcase" />
      <section aria-labelledby="collection-title" {...attrs} className="showcase showcase-collection">
        <div className="showcase-head">
          <h2 id="collection-title" className="showcase-title">{t("collection")}</h2>
          <p className="showcase-lead">{t("description")}</p>
          <Link className="showcase-link" href={`/${regionKey}/products`}>{t("viewProducts")}</Link>
        </div>
        <ProductList region={regionKey} variant="tiles" />
      </section>
      <LegalLinks region={regionKey} />
    </>
  );
}
