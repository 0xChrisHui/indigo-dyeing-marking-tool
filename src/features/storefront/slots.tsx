"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { regionKey } from "@/lib/contracts";
import { Button } from "@/components/ui/button";

type Props = { whatsapp?: string; group?: boolean };

export function ConsultEntrySlot({ whatsapp, group = false }: Props = {}) {
  const params = useParams();
  const region = regionKey.safeParse(params.region);
  const t = useTranslations("storefront");
  if (!region.success) return null;
  if (region.data === "cn") {
    return <Link className="underline" href="/cn/contact">{t(group ? "groupQuote" : "contact")}</Link>;
  }

  const label = t(group ? "groupQuote" : "whatsapp");
  if (!whatsapp) {
    return (
      <div>
        <Button disabled>{label}</Button>
        <p className="mt-2 text-sm text-muted-foreground">{t("pendingSetup")}</p>
      </div>
    );
  }
  const url = new URL("https://wa.me/" + whatsapp);
  if (group) url.searchParams.set("text", t("groupMessage"));
  return <Button asChild><a href={url.href}>{label}</a></Button>;
}
