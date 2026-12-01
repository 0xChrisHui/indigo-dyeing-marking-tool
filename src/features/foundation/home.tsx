"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { getLandingCopy } from "../../../config/site";
import { HeroFxSlot } from "@/features/visual-fx/slots";
import { ConsultEntrySlot } from "@/features/storefront/slots";
import type { RegionKey } from "@/lib/contracts";

export function FoundationHome({ region }: { region?: RegionKey } = {}) {
  const t = useTranslations("foundation");
  const copy = region ? getLandingCopy(region) : undefined;
  return (
    <>
      <h1>{copy?.title ?? t("title")}</h1>
      <p>{copy?.description ?? t("description")}</p>
      {copy && copy.sellingPoints.length > 0 && <ul>{copy.sellingPoints.map((point) => <li key={point}>{point}</li>)}</ul>}
      <Image src="/fixtures/storefront/indigo-hero-sample.png" width={1672} height={941} alt={t("hero")} className="hero-image" sizes="(max-width: 72rem) 100vw, 72rem" preload />
      <HeroFxSlot />
      <ConsultEntrySlot />
    </>
  );
}
