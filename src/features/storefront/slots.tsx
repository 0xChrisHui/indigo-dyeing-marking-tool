"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { copyAttributes } from "./language";

export function ConsultEntrySlot() {
  const { region } = useParams<{ region?: string }>();
  const locale = useLocale();
  const t = useTranslations("storefront");
  if (!region) return null;
  return <Link {...copyAttributes(locale, locale.startsWith("zh") ? locale : "en")} className="underline" href={`/${region}/contact`}>{t("contact")}</Link>;
}
