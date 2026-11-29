"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { regionKey } from "@/lib/contracts";

export function ConsultEntrySlot() {
  const t = useTranslations("storefront");
  const region = regionKey.safeParse(usePathname().split("/")[1]);
  if (!region.success) return null;
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-2">
      <Link className="underline" href={`/${region.data}/contact`}>{t("contact")}</Link>
      {region.data !== "cn" && (
        <Link className="underline" href={`/${region.data}/contact#group-quote`}>{t("groupQuote")}</Link>
      )}
    </div>
  );
}
