"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

export function ConsultEntrySlot() {
  const { region } = useParams<{ region?: string }>();
  const locale = useLocale();
  const t = useTranslations("storefront");
  if (!region) return null;
  return <Link lang={locale.startsWith("zh") ? locale : "en"} className="underline" href={`/${region}/contact`}>{t("contact")}</Link>;
}
