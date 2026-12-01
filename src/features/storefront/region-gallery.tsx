import Image from "next/image";
import type { RegionContext } from "@/lib/contracts";
import { cn } from "@/lib/utils";
import { priceForRegion } from "./catalog";
import { galleryCopy } from "./copy";
import { homeGallery, regionGallery } from "./gallery";
import { formatPrice } from "./price";
import "./showcase.css";

type Variant = "grid" | "showcase";

// In the showcase layout the first of the five tiles spans the whole row on wider screens.
const featured = new Set([0]);
// Only the products grid has photos near the fold (five across on wide screens). On the home page the Playground
// and the hero sit above the gallery and own the high-priority loads, so every showcase photo stays lazy.
const eagerCount: Record<Variant, number> = { showcase: 0, grid: 5 };

function galleryItems(context: RegionContext, list: typeof regionGallery) {
  const { locale, regionKey, displayCurrency } = context;
  const t = galleryCopy(locale);
  const numberFormat = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2 });
  return {
    t,
    items: list(regionKey).map((item) => ({
      ...item,
      alt: t("galleryImage", { motif: t(`galleryMotifs.${item.id}`) }),
      label: t("galleryItem", { number: numberFormat.format(item.number) }),
      price: formatPrice(locale, displayCurrency, priceForRegion(item.displayPrice, context).amount),
    })),
  };
}

export function RegionGallery({ context, variant = "grid" }: { context: RegionContext; variant?: Variant }) {
  const { locale } = context;
  // The home page shows five of the ten pieces (the rest live in the Playground); /products shows all ten.
  const { t, items } = galleryItems(context, variant === "showcase" ? homeGallery : regionGallery);

  if (variant === "showcase") {
    return (
      <section aria-labelledby="region-gallery-title" lang={locale} className="showcase">
        <div className="showcase-head">
          <h2 id="region-gallery-title" className="showcase-title">{t("galleryTitle")}</h2>
          <p className="showcase-lead">{t("gallerySubtitle")}</p>
        </div>
        <ul role="list" className="showcase-tiles">
          {items.map(({ id, src, width, height, alt, label, price }, index) => (
            <li key={id} className={cn("showcase-tile", featured.has(index) && "showcase-tile-wide")}>
              <div className="showcase-photo">
                <Image
                  src={src}
                  alt={alt}
                  width={width}
                  height={height}
                  loading={index < eagerCount.showcase ? "eager" : "lazy"}
                  sizes={featured.has(index) ? "(min-width: 74rem) 72rem, 100vw" : "(min-width: 74rem) 36rem, (min-width: 48rem) 50vw, 100vw"}
                />
              </div>
              <div className="showcase-caption">
                <p className="showcase-label">{label}</p>
                <p className="showcase-price"><bdi dir="ltr">{price}</bdi></p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section aria-labelledby="region-gallery-title" lang={locale} className="grid gap-4">
      <h2 id="region-gallery-title" className="text-3xl">{t("galleryTitle")}</h2>
      <ul role="list" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {items.map(({ id, src, width, height, alt, label, price }, index) => (
          <li key={id} className="min-w-0 overflow-hidden rounded-md border border-border bg-surface">
            <Image
              src={src}
              alt={alt}
              width={width}
              height={height}
              loading={index < eagerCount.grid ? "eager" : "lazy"}
              fetchPriority={index === 0 ? "high" : undefined}
              sizes="(min-width: 74rem) 14rem, (min-width: 64rem) 20vw, (min-width: 48rem) 33vw, 50vw"
              className="block h-auto w-full"
            />
            <div className="grid gap-1 px-3 py-2.5">
              <p className="font-medium">{label}</p>
              <p className="text-sm"><bdi>{price}</bdi></p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
