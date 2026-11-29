"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { HeroFxSlot } from "@/features/visual-fx/slots";
import { ConsultEntrySlot } from "@/features/storefront/slots";

export function FoundationHome() {
  const t = useTranslations("foundation");
  return (
    <>
      <h1>{t("title")}</h1>
      <p>{t("description")}</p>
      <Image src="/fixtures/storefront/indigo-hero-sample.png" width={1672} height={941} alt={t("hero")} className="hero-image" sizes="(max-width: 72rem) 100vw, 72rem" preload />
      <HeroFxSlot />
      <ConsultEntrySlot />
    </>
  );
}
