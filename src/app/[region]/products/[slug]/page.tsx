import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { readApprovedSamples } from "@/features/content-library/read";
import { ProductViewerSlot } from "@/features/foundation/slots";
import { readProduct } from "@/features/storefront/catalog";
import { storefrontContext } from "@/features/storefront/context";
import { storefrontCopy } from "@/features/storefront/copy";
import { PolicyLinks } from "@/features/storefront/legal";
import { exampleCategory } from "@/features/storefront/metadata";

export default async function ProductPage({ params }: { params: Promise<{ region: string; slug: string }> }) {
  const { region, slug } = await params;
  const context = await storefrontContext(region);
  const [entry, copy, samples] = await Promise.all([
    readProduct(slug, context), storefrontCopy(context.locale), readApprovedSamples(context.regionKey),
  ]);
  if (!entry) notFound();

  const { product, prices } = entry;
  const title = exampleCategory(product.slug) ? copy.categories[product.category] : product.title;
  const sample = samples.find((design) => design.status === "approved" && design.regionKeys.includes(context.regionKey));
  const money = new Intl.NumberFormat(context.locale, { style: "currency", currency: prices.currency, numberingSystem: "latn" });
  const sizes = new Map(Object.entries(copy.variants));
  const variants = prices.tiers.map((tier) => ({ ...tier, label: sizes.get(tier.size) ?? tier.size }));
  const prefix = "/" + context.regionKey;

  return (
    <div className="grid gap-8">
      <div>
        <Link className="underline" href={prefix + "/products"}>{copy.catalog}</Link>
        <h1 className="mbs-3">{title}</h1>
        <p>{copy.concept}</p>
      </div>
      <div className="grid gap-8 md:grid-cols-2">
        <div className="grid content-start gap-4">
          {sample && (
            <figure>
              <div className="relative aspect-square overflow-hidden rounded-lg bg-muted">
                <Image src={sample.imageRoute} alt={sample.title} fill sizes="(max-width: 48rem) 100vw, 36rem" className="object-cover" unoptimized />
              </div>
              <figcaption className="mbs-2 text-muted-foreground">{copy.illustration}</figcaption>
            </figure>
          )}
          <ProductViewerSlot />
        </div>
        <div className="grid content-start gap-6">
          {variants.length > 0 && (
            <>
              <div>
                <table className="w-full border-collapse text-start">
                  <caption className="pbe-2 text-start text-xl font-semibold">{copy.tiers}</caption>
                  <thead className="bg-muted">
                    <tr>
                      <th scope="col" className="px-3 py-2 text-start">{copy.size}</th>
                      <th scope="col" className="px-3 py-2 text-start">{copy.price}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {variants.map(({ size, label, amount }) => (
                      <tr key={size} className="border-be border-border">
                        <th scope="row" className="px-3 py-2 text-start font-medium"><bdi>{label}</bdi></th>
                        <td className="px-3 py-2"><bdi dir="ltr">{money.format(amount / 100)}</bdi></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mbs-2 text-sm text-muted-foreground">{copy.samplePrice}</p>
              </div>
              <div>
                <h2 className="text-xl">{copy.sizes}</h2>
                <ul aria-label={copy.sizes} className="mbs-2 list-disc ps-5">
                  {variants.map(({ size, label }) => <li key={size}><bdi>{label}</bdi></li>)}
                </ul>
              </div>
            </>
          )}
          <div className="grid gap-2">
            <p>{copy.leadTime}</p>
            <p>{copy.duties}</p>
          </div>
          <div>
            <Button asChild><Link href={prefix + "/customize"}>{copy.customize}</Link></Button>
          </div>
        </div>
      </div>
      <PolicyLinks context={context} />
    </div>
  );
}
