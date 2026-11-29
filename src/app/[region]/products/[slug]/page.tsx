import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ProductViewerSlot } from "@/features/foundation/slots";
import { findProduct, productPrices } from "@/features/storefront/catalog";
import { storefrontContext, storefrontTranslations } from "@/features/storefront/context";
import { SampleGallery } from "@/features/storefront/gallery";
import { LegalLinks } from "@/features/storefront/legal";
import styles from "@/features/storefront/storefront.module.css";

type Props = { params: Promise<{ region: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { region, slug } = await params;
  const product = findProduct(slug);
  if (!product) notFound();
  const context = await storefrontContext(region);
  const t = await storefrontTranslations(context.locale);
  return { title: t(product.name), description: t(product.name + "Description") };
}

export default async function ProductPage({ params }: Props) {
  const { region, slug } = await params;
  const context = await storefrontContext(region);
  const product = findProduct(slug);
  if (!product) notFound();
  const [t, prices] = await Promise.all([storefrontTranslations(context.locale), productPrices(slug, context)]);
  if (!prices) notFound();
  const format = new Intl.NumberFormat(context.locale, { style: "currency", currency: prices.currency });
  const sizeMessages = new Map([
    ["standard", slug === "sample-scarf" ? "smallScarf" : "standard"],
    ["large", slug === "sample-scarf" ? "largeScarf" : "large"],
  ]);
  const labelSize = (size: string) => {
    const message = sizeMessages.get(size);
    return message ? t(message) : size;
  };
  return (
    <>
      <Link className="mb-5 inline-block underline" href={`/${region}/products`}>{t("browse")}</Link>
      <h1>{t(product.name)}</h1>
      <p className="mb-4">{t(product.name + "Description")}</p>
      <p className="mb-2 font-semibold">{t("concept")}</p>
      <p>{t("leadTime")}</p>
      {region !== "cn" && <p>{t("duties")}</p>}
      <div className="mt-6">
        <h2 className="mb-2 text-xl">{t("sizes")}</h2>
        <ul aria-label={t("sizes")} className="flex flex-wrap gap-2">
          {prices.tiers.map(({ size }) => <li className="rounded border border-border px-3 py-1" key={size}><bdi>{labelSize(size)}</bdi></li>)}
        </ul>
      </div>
      <table className={`my-6 ${styles.priceTable}`}>
        <caption className="text-xl font-semibold">{t("priceTiers")}</caption>
        <thead><tr><th scope="col">{t("size")}</th><th scope="col">{t("samplePrice")}</th></tr></thead>
        <tbody>
          {prices.tiers.map(({ size, amount }) => (
            <tr key={size}>
              <th scope="row"><bdi>{labelSize(size)}</bdi></th>
              <td><bdi dir="ltr">{format.format(amount / 100)}</bdi></td>
            </tr>
          ))}
        </tbody>
      </table>
      <Button asChild><Link href={`/${region}/customize?product=${encodeURIComponent(slug)}`}>{t("customize")}</Link></Button>
      <ProductViewerSlot />
      <SampleGallery context={context} />
      <LegalLinks context={context} />
    </>
  );
}
