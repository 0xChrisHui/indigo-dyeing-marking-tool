"use client";

import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Suspense, useEffect, useState, type ComponentType } from "react";
import { Button } from "@/components/ui/button";
import { useEffectsAvailable } from "./capability";
import type { ProductModelProps } from "./product-model";
import "./visual-fx.css";

const loadTimeout = 6000;

function useCopyLanguage() {
  const locale = useLocale();
  return locale === "zh" || locale === "zh-Hant" ? locale : "en";
}

function HeroEffect() {
  const t = useTranslations("visual-fx");
  const lang = useCopyLanguage();
  const [Dye, setDye] = useState<ComponentType<{ label: string; lang: string }>>();
  useEffect(() => {
    let active = true;
    const timeout = window.setTimeout(() => { active = false; }, loadTimeout);
    import("./hero-dye").then(({ HeroDye }) => {
      if (active) setDye(() => HeroDye);
    }).catch(() => {
      // The existing hero image remains visible.
    }).finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, []);

  return Dye ? <Dye label={t("dye")} lang={lang} /> : null;
}

function EligibleHero() {
  return useEffectsAvailable() ? <HeroEffect /> : null;
}

function HeroGate() {
  if (useSearchParams().get("fx") === "off") return null;
  // The linen is static, so it stays under data-saving and reduced-motion; only the dye canvas is gated.
  return <><div className="fx-cloth" aria-hidden="true" /><EligibleHero /></>;
}

export function HeroFxSlot() {
  return <Suspense><HeroGate /></Suspense>;
}

function StaticProductImage() {
  const t = useTranslations("visual-fx");
  return (
    <Image
      className="fx-product-swatch rounded-md"
      src="/fixtures/visual-fx/denim-fabric-diffuse-1k.jpg"
      alt={t("staticProduct")}
      width={384}
      height={384}
    />
  );
}

function ProductPreview() {
  const t = useTranslations("visual-fx");
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const [preview, setPreview] = useState<{ Model: ComponentType<ProductModelProps>; model: Blob }>();

  useEffect(() => {
    if (status !== "loading") return;
    const download = new AbortController();
    const timeout = window.setTimeout(() => {
      setStatus((current) => current === "loading" ? "failed" : current);
    }, loadTimeout);
    const cloth = fetch("/fx/indigo-cloth.glb", { signal: download.signal }).then((response) => {
      if (!response.ok) throw new Error("Could not download the example cloth.");
      return response.blob();
    });

    Promise.all([import("./product-model"), cloth]).then(([{ ProductModel }, model]) => {
      if (!download.signal.aborted) setPreview({ Model: ProductModel, model });
    }).catch(() => {
      if (!download.signal.aborted) setStatus("failed");
    });
    return () => {
      download.abort();
      clearTimeout(timeout);
    };
  }, [status]);

  const active = status === "loading" || status === "ready" ? preview : undefined;

  return (
    <>
      {active ? (
        <active.Model ready={status === "ready"} setStatus={setStatus} model={active.model} fallback={<StaticProductImage />} />
      ) : <StaticProductImage />}
      {status === "idle" && (
        <Button type="button" variant="outline" onClick={() => setStatus("loading")}>
          {t("view")}
        </Button>
      )}
      {status === "loading" && <p role="status">{t("loading")}</p>}
    </>
  );
}

function EligibleProduct() {
  return useEffectsAvailable() ? <ProductPreview /> : <StaticProductImage />;
}

function ProductGate() {
  return useSearchParams().get("fx") === "off" ? <StaticProductImage /> : <EligibleProduct />;
}

export function ProductViewerSlot() {
  const pathname = usePathname();
  const lang = useCopyLanguage();
  const t = useTranslations("visual-fx");

  if (!/^\/[^/]+\/products\/[^/]+\/?$/.test(pathname)) return null;

  return (
    <figure lang={lang} className="grid min-w-0 gap-3 rounded-md border border-border bg-surface p-3">
      <Suspense fallback={<StaticProductImage />}><ProductGate /></Suspense>
      <figcaption className="text-sm text-muted-foreground">{t("sample")}</figcaption>
    </figure>
  );
}
