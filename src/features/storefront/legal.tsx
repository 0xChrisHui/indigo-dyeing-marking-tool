import type { RegionContext } from "@/lib/contracts";
import { storefrontTranslations } from "./context";

export const legalDocuments = ["terms", "privacy", "returns", "report"] as const;

export async function LegalLinks({ context }: { context: RegionContext }) {
  const t = await storefrontTranslations(context.locale);
  return (
    <footer className="mt-14 border-t border-border pt-5">
      <nav aria-label={t("legal")} className="flex flex-wrap gap-x-5 gap-y-2">
        {legalDocuments.map((name) => <a className="underline" href={`/${context.regionKey}/${name}`} key={name}>{t(name)}</a>)}
      </nav>
    </footer>
  );
}
