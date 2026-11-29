import Link from "next/link";
import { LegalLinks, legalDocuments } from "@/features/storefront/links";
import { storefrontRegion } from "@/features/storefront/presentation";

export async function LegalPage({ region, slug }: { region: string; slug: (typeof legalDocuments)[number] }) {
  const { context: { regionKey }, language, t } = await storefrontRegion(region);
  return (
    <>
      <article lang={language} className="card grid max-w-2xl gap-3 rounded-md">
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
