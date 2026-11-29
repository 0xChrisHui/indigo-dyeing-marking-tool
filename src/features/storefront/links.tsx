import Link from "next/link";
import type { RegionKey } from "@/lib/contracts";
import { storefrontRegion } from "./presentation";

export const legalDocuments = ["terms", "privacy", "returns", "report"] as const;

export async function LegalLinks({ region }: { region: RegionKey }) {
  const { t, language } = await storefrontRegion(region);
  return (
    <footer lang={language} className="mt-12 border-t border-border pt-4">
      <nav aria-label={t("legal")} className="flex flex-wrap gap-x-5 gap-y-2">
        {legalDocuments.map((slug) => <Link className="underline" key={slug} href={`/${region}/${slug}`}>{t(slug)}</Link>)}
      </nav>
    </footer>
  );
}
