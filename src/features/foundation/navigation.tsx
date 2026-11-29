"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { regionKey, type Locale, type RegionContext } from "@/lib/contracts";

import { languagesForRegion } from "@/lib/regions";

const languageNames: Record<Locale, string> = { en: "English", es: "Español", ar: "العربية", zh: "简体中文", "zh-Hant": "繁體中文" };

export function Navigation({ context }: { context: RegionContext }) {
  const t = useTranslations("foundation");
  const prefix = "/" + context.regionKey;
  const [region, setRegion] = useState(context.regionKey);
  const languages = languagesForRegion(region);
  return (
    <header>
      <nav aria-label={t("title")} className="navigation">
        <Link href={prefix}>{t("shop")}</Link>
        <Link href={prefix + "/how-it-works"}>{t("how")}</Link>
        <Link href={prefix + "/contact"}>{t("contact")}</Link>
        <details className="region-menu">
          <summary>{t("region")}</summary>
          <form action="/api/region" method="post">
            <label>{t("region")} <select name="region" value={region} onChange={(event) => setRegion(regionKey.parse(event.target.value))}>
              {regionKey.options.map((key) => <option key={key} value={key}>{key.toUpperCase()}</option>)}
            </select></label>
            <label>{t("language")} <select name="language" key={region} defaultValue={region === context.regionKey ? context.locale : languages[0]}>
              {languages.map((language) => <option key={language} value={language} lang={language}>{languageNames[language]}</option>)}
            </select></label>
            <Button type="submit">{t("apply")}</Button>
          </form>
        </details>
        {context.regionKey === "cn" && (
          <form action="/api/region" method="post">
            <input name="region" type="hidden" value="cn" />
            <input name="language" type="hidden" value={context.locale === "zh-Hant" ? "zh" : "zh-Hant"} />
            <Button type="submit" variant="outline">{context.locale === "zh-Hant" ? "简体" : "繁體"}</Button>
          </form>
        )}
      </nav>
    </header>
  );
}
