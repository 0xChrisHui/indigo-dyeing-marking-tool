import Link from "next/link";
import type { RegionContext } from "@/lib/contracts";
import { priceForRegion } from "./catalog";
import { galleryCopy } from "./copy";
import { displayPrice, playgroundItems } from "./gallery";
import { uploadAvailable } from "./playground-data";
import { PlaygroundClient, type PlaygroundCopy } from "./playground-client";
import { formatPrice } from "./price";
import "./playground.css";

type Strip<T> = T extends `playground.${infer Key}` ? Key : never;
type PlaygroundKey = Strip<Parameters<ReturnType<typeof galleryCopy>>[0]>;

// Home-page Playground: a 16:9 stage, five tiles and an upload tile. The tiles show the original source images and
// the stage shows the plain indigo result of the picked one (see playground-data.ts). All text is resolved here so the client part ships no message catalog.
export function Playground({ context }: { context: RegionContext }) {
  const { locale, regionKey, displayCurrency } = context;
  const t = galleryCopy(locale);
  const uploadEnabled = uploadAvailable(regionKey);
  const price = formatPrice(locale, displayCurrency, priceForRegion(displayPrice, context).amount);
  const items = playgroundItems(regionKey).map((item) => {
    const motif = t(`galleryMotifs.${item.id}`);
    const license = item.license === "unknown" ? t("playground.licenseUnknown")
      : item.license === "public-domain" ? t("playground.licensePublic") : item.license;
    return {
      id: item.id,
      sourceSrc: item.sourceSrc,
      indigoSrc: item.indigoSrc,
      sourceAlt: t("playground.sourceAlt", { motif }),
      indigoAlt: t("playground.indigoAlt", { motif }),
      motif,
      price,
      credit: t("playground.sourceLine", { credit: item.credit, license }),
      creditUrl: item.url,
    };
  });
  const text = (key: PlaygroundKey) => t(`playground.${key}`);
  const copy: PlaygroundCopy = {
    group: text("group"), upload: text("upload"), uploadSoon: text("uploadSoon"), unavailable: text("unavailable"),
    another: text("another"), yours: text("yours"), resultAlt: text("resultAlt"), disclaimer: text("disclaimer"),
    full: text("full"), uploading: text("uploading"), generating: text("generating"),
    generatingHint: text("generatingHint"), slow: text("slow"), cancel: text("cancel"), retry: text("retry"),
    ready: text("ready"),
    errors: {
      heic: text("errors.heic"), format: text("errors.format"), size: text("errors.size"), limit: text("errors.limit"),
      uploadError: text("errors.uploadError"), dailyLimit: text("errors.dailyLimit"),
      previewError: text("errors.previewError"), timeout: text("errors.timeout"), uncertain: text("errors.uncertain"),
      rejected: text("errors.rejected"), failedFinal: text("errors.failedFinal"),
    },
  };

  return (
    <section aria-labelledby="playground-title" lang={locale} className="showcase playground">
      <div className="showcase-head">
        <h2 id="playground-title" className="showcase-title">{text("title")}</h2>
        <p className="showcase-lead">{text(uploadEnabled ? "lead" : "leadSamples")}</p>
        <Link className="showcase-link" href={`/${regionKey}/customize`} prefetch={false}>{text("full")}</Link>
      </div>
      <PlaygroundClient region={regionKey} items={items} copy={copy} price={price} uploadEnabled={uploadEnabled} />
    </section>
  );
}
