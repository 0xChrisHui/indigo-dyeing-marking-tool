import Image from "next/image";
import type { RegionContext } from "@/lib/contracts";
import { priceForRegion } from "./catalog";
import { galleryCopy } from "./copy";
import { regionGallery } from "./gallery";

export function RegionGallery({ context }: { context: RegionContext }) {
  const { locale, regionKey, displayCurrency } = context;
  const t = galleryCopy(locale);
  const numberFormat = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2 });
  const priceFormat = new Intl.NumberFormat(locale, { style: "currency", currency: displayCurrency });

  return (
    <section aria-labelledby="region-gallery-title" lang={locale} className="grid gap-4">
      <h2 id="region-gallery-title" className="text-3xl">{t("galleryTitle")}</h2>
      <ul role="list" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {regionGallery(regionKey).map(({ id, number, src, width, height, displayPrice }) => {
          const values = { number: numberFormat.format(number) };
          const { amount } = priceForRegion(displayPrice, context);
          return (
            <li key={id} className="min-w-0 overflow-hidden rounded-md border border-border bg-surface">
              <Image
                src={src}
                alt={t("galleryImage", { motif: t(`galleryMotifs.${id}`) })}
                width={width}
                height={height}
                loading="lazy"
                sizes="(min-width: 74rem) 14rem, (min-width: 64rem) 20vw, (min-width: 48rem) 33vw, 50vw"
                className="block h-auto w-full"
              />
              <div className="grid gap-1 px-3 py-2.5">
                <p className="font-medium">{t("galleryItem", values)}</p>
                <p className="text-sm"><bdi>{priceFormat.format(amount / 100)}</bdi></p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
