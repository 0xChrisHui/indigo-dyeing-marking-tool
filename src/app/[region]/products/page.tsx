import Link from "next/link";
import { catalog } from "@/features/storefront/catalog";
import { storefrontContext, storefrontTranslations } from "@/features/storefront/context";
import { SampleGallery } from "@/features/storefront/gallery";
import { LegalLinks } from "@/features/storefront/legal";
import styles from "@/features/storefront/storefront.module.css";

export default async function ProductsPage({ params }: { params: Promise<{ region: string }> }) {
  const context = await storefrontContext((await params).region);
  const t = await storefrontTranslations(context.locale);
  return (
    <>
      <h1>{t("browse")}</h1>
      <p className="mb-6">{t("concept")}</p>
      <ul className={styles.productGrid}>
        {Object.entries(catalog).map(([slug, product]) => (
          <li className="rounded border border-border bg-surface p-5" key={slug}>
            <h2 className="text-2xl"><Link className="underline" href={`/${context.regionKey}/products/${slug}`}>{t(product.name)}</Link></h2>
            <p className="mt-3">{t(product.name + "Description")}</p>
          </li>
        ))}
      </ul>
      <SampleGallery context={context} />
      <LegalLinks context={context} />
    </>
  );
}
