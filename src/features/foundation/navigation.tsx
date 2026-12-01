"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FocusEvent } from "react";
import { useTranslations } from "next-intl";
import { getRegionLabel } from "../../../config/site";
import { Button } from "@/components/ui/button";
import { regionKey, type Locale, type RegionContext } from "@/lib/contracts";

import { languagesForRegion } from "@/lib/regions";

const languageNames: Record<Locale, string> = { en: "English", es: "Español", ar: "العربية", zh: "简体中文", "zh-Hant": "繁體中文" };

function GlobeIcon() {
  return (
    <svg className="region-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.5 2.4 3.8 5.4 3.8 9s-1.3 6.6-3.8 9c-2.5-2.4-3.8-5.4-3.8-9S9.5 5.4 12 3z" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg className="region-menu-chevron" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M1.5 1.5 6 6l4.5-4.5" />
    </svg>
  );
}

export function Navigation({ context }: { context: RegionContext }) {
  const t = useTranslations("foundation");
  const prefix = "/" + context.regionKey;
  const [region, setRegion] = useState(context.regionKey);
  const languages = languagesForRegion(region);
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (event: Event) => {
      const element = menu.current;
      if (!element?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        element.open = false;
        element.querySelector("summary")?.focus();
      } else if (!(event.target instanceof Node && element.contains(event.target))) {
        element.open = false;
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  function closeWhenFocusLeaves(event: FocusEvent<HTMLDetailsElement>) {
    const next = event.relatedTarget;
    if (menu.current?.open && next instanceof Node && !menu.current.contains(next)) menu.current.open = false;
  }

  return (
    <header>
      <nav aria-label={t("title")} className="navigation">
        <Link href={prefix}>{t("shop")}</Link>
        <Link href={prefix + "/how-it-works"}>{t("how")}</Link>
        <Link href={prefix + "/contact"}>{t("contact")}</Link>
        <details className="region-menu" ref={menu} onBlur={closeWhenFocusLeaves}>
          <summary>
            <GlobeIcon />
            <span className="region-menu-text">
              <span className="region-menu-caption">{t("region")}</span>
              <span className="region-menu-value">
                <bdi>{context.regionKey.toUpperCase()}</bdi> · <span lang={context.locale}>{languageNames[context.locale]}</span>
              </span>
            </span>
            <ChevronIcon />
          </summary>
          <form className="region-panel" action="/api/region" method="post">
            <label className="region-field">
              <span className="region-field-label">{t("regionField")}</span>
              <select name="region" aria-label={t("region")} value={region} onChange={(event) => setRegion(regionKey.parse(event.target.value))}>
                {regionKey.options.map((key) => <option key={key} value={key}>{getRegionLabel(key, context.locale) ?? key.toUpperCase() + " · " + t("regions." + key)}</option>)}
              </select>
            </label>
            <label className="region-field">
              <span className="region-field-label">{t("language")}</span>
              <select name="language" key={region} defaultValue={region === context.regionKey ? context.locale : languages[0]}>
                {languages.map((language) => <option key={language} value={language} lang={language}>{languageNames[language]}</option>)}
              </select>
            </label>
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
