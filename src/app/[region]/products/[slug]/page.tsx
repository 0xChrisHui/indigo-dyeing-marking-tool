import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { readApprovedSamples } from "@/features/content-library/read";
import { ProductViewerSlot } from "@/features/foundation/slots";
import { getProduct, productLabel, productPrices } from "@/features/storefront/catalog";
import { LegalLinks } from "@/features/storefront/links";
import { pageMetadata } from "@/features/storefront/page-metadata";
import { formatPrice } from "@/features/storefront/price";
import { storefrontRegion } from "@/features/storefront/presentation";
import { jsonLdText, productJsonLd } from "@/features/storefront/seo";

type Props = { params: Promise<{ region: string; slug: string }> };

// The bundled example stands in for the product picture until an approved library sample exists.
const exampleImage = "/fixtures/content-library/rings-sample.jpg";

export async function generateMetadata({ params }: Props) {
  const { region, slug } = await params;
  const { context, t } = await storefrontRegion(region);
  const product = getProduct(slug);
  return product ? pageMetadata(region, {
    title: { text: productLabel(product.name, context.regionKey, t(product.name)) }, alternatesPath: `/products/${product.slug}`,
  }) : {};
}

export default async function ProductPage({ params }: Props) {
  const { region, slug } = await params;
  const { context, t, language, attrs } = await storefrontRegion(region);
  const product = getProduct(slug);
  if (!product) notFound();
  const sample = (await readApprovedSamples(context.regionKey))
    .find((design) => design.status === "approved" && design.regionKeys.includes(context.regionKey));
  const { currency, tiers } = productPrices(product, context);
  const priceLocale = context.locale === "ar" ? context.locale : language;
  const name = productLabel(product.name, context.regionKey, t(product.name));
  const structuredData = productJsonLd({ name, description: t("description"), image: sample?.imageRoute ?? exampleImage });
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(structuredData) }} />
      <article {...attrs} className="grid items-start gap-8 md:grid-cols-2">
        <section className="grid gap-3">
          <Link className="w-fit underline" href={`/${region}/products`}>{t("collection")}</Link>
          <h1>{name}</h1>
          <p>{t("concept")}</p>
          <p>{t("leadTime")}</p>
          <p>{t("duties")}</p>
          <div className="mt-2">
            <Button asChild>
              <Link href={`/${region}/customize?product=${product.slug}`}>{t("customize")}</Link>
            </Button>
          </div>
          {sample && (
            <figure className="mt-3">
              <div className="relative aspect-video overflow-hidden rounded-md bg-muted">
                <Image fill loading="eager" fetchPriority="high" sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" src={sample.imageRoute} alt={sample.title} />
              </div>
              <figcaption className="mt-2 text-muted-foreground">{t("illustration")}</figcaption>
            </figure>
          )}
          <ProductViewerSlot />
        </section>
        <section className="card grid gap-4 rounded-md">
          <h2 className="text-2xl">{t("priceTiers")}</h2>
          <p>{t("samplePrice")}</p>
          <table aria-label={t("priceTiers")} className="w-full text-start">
            <thead><tr className="border-b border-border"><th scope="col" className="py-2 text-start">{t("size")}</th><th scope="col" className="text-start">{t("unitPrice")}</th></tr></thead>
            <tbody>{tiers.map(({ sizes, amount }) => (
              <tr key={sizes.join(", ")} className="border-b border-border">
                <td className="py-2"><bdi dir="ltr">{sizes.join(", ")}</bdi></td>
                <td><bdi dir="ltr" lang={priceLocale}>{formatPrice(priceLocale, currency, amount)}</bdi></td>
              </tr>
            ))}</tbody>
          </table>
          <h2 className="text-2xl">{t("sizes")}</h2>
          <ul aria-label={t("sizes")} className="flex flex-wrap gap-2">
            {tiers.flatMap((tier) => tier.sizes).map((size) => <li key={size} className="rounded bg-muted px-3 py-1"><bdi dir="ltr">{size}</bdi></li>)}
          </ul>
        </section>
      </article>
      <LegalLinks region={context.regionKey} />
    </>
  );
}
