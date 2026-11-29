import Link from "next/link";
import { notFound } from "next/navigation";
import { storefrontContext, storefrontTranslations } from "@/features/storefront/context";
import { legalDocuments, LegalLinks } from "@/features/storefront/legal";

type Props = { params: Promise<{ region: string; document: string }> };

export default async function LegalPage({ params }: Props) {
  const { region, document } = await params;
  const name = legalDocuments.find((name) => name === document);
  if (!name) notFound();
  const context = await storefrontContext(region);
  const t = await storefrontTranslations(context.locale);
  return (
    <>
      <h1>{t("legalPending")}</h1>
      <h2 className="mb-3 text-2xl">{t(name)}</h2>
      <p className="max-w-prose">{t(name + "Description")}</p>
      {name === "report" && <Link className="mt-4 inline-block underline" href={`/${region}/contact`}>{t("contact")}</Link>}
      <LegalLinks context={context} />
    </>
  );
}
