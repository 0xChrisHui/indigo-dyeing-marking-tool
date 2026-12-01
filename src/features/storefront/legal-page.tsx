import Link from "next/link";
import { LegalLinks, legalDocuments } from "@/features/storefront/links";
import { pageMetadata } from "@/features/storefront/page-metadata";
import { storefrontRegion } from "@/features/storefront/presentation";

type LegalSlug = (typeof legalDocuments)[number];

export function legalMetadata(region: string, slug: LegalSlug) {
  return pageMetadata(region, { title: slug, description: slug === "report" ? "reportHelp" : "review" });
}

export async function LegalPage({ region, slug }: { region: string; slug: LegalSlug }) {
  const { context: { regionKey }, attrs, t } = await storefrontRegion(region);
  return (
    <>
      <article {...attrs} className="card grid max-w-2xl gap-3 rounded-md">
        <h1>{t(slug)}</h1>
        <h2 className="text-2xl">{t("review")}</h2>
        {slug === "report" && <>
          <p>{t("reportHelp")}</p>
          <Link className="w-fit underline" href={`/${regionKey}/contact`}>{t("contact")}</Link>
        </>}
      </article>
      <LegalLinks region={regionKey} />
    </>
  );
}
