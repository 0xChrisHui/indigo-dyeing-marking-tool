"use client";

import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { RegionKey, SampleDesign } from "@/lib/contracts";
import { ImageUploadError, sendImage, type UploadError } from "./client-upload";
import { acceptedTypes } from "./upload-config";

type Source = { source: "sample" | "upload"; id: string };
type Preview = {
  id: string;
  state: "pending" | "ready" | "failed" | "uncertain" | "rejected";
  attempts: number;
  imageRoute?: string;
};
type State = { uploadId: string | null; preview?: Preview };

const endpoint = "/api/customize/previews";
const resultClass = "min-w-0 rounded-sm border border-border bg-surface p-4 sm:p-6";

export function Customize({ region, samples }: { region: RegionKey; samples: SampleDesign[] }) {
  const t = useTranslations("customize");
  const input = useRef<HTMLInputElement>(null);
  const [showSamples, setShowSamples] = useState(false);
  const [source, setSource] = useState<Source>();
  const [preview, setPreview] = useState<Preview>();
  const [uploadName, setUploadName] = useState("");
  const [active, setActive] = useState<"loading" | "uploading" | "generating" | null>("loading");
  const [message, setMessage] = useState<UploadError | "dailyLimit" | "previewError">();
  const pendingId = preview?.state === "pending" ? preview.id : undefined;

  useEffect(() => {
    const controller = new AbortController();
    async function restore() {
      try {
        const response = await fetch(endpoint + "?region=" + region, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) return;
        const data: State = await response.json();
        if (controller.signal.aborted) return;
        if (data.uploadId && region !== "cn") setSource({ source: "upload", id: data.uploadId });
        setPreview(data.preview);
      } catch {
        if (!controller.signal.aborted) setMessage("previewError");
      } finally {
        if (!controller.signal.aborted) setActive(null);
      }
    }
    void restore();
    return () => controller.abort();
  }, [region]);

  useEffect(() => {
    if (!pendingId) return;
    const controller = new AbortController();
    const started = Date.now();
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch(endpoint + "?region=" + region + "&id=" + pendingId, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Preview state unavailable.");
        const data: State = await response.json();
        if (controller.signal.aborted) return;
        if (data.preview?.state !== "pending") setPreview(data.preview);
        else if (Date.now() - started > 20_000) {
          setPreview(undefined);
          setMessage("previewError");
        }
      } catch {
        if (!controller.signal.aborted) {
          setPreview(undefined);
          setMessage("previewError");
        }
      }
    }, 1200);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [pendingId, region]);

  async function chooseUpload(file: File) {
    setActive("uploading");
    setMessage(undefined);
    setPreview(undefined);
    setSource(undefined);
    setUploadName("");
    try {
      const id = await sendImage(file, region);
      setSource({ source: "upload", id });
      setShowSamples(false);
      setUploadName(file.name);
    } catch (error) {
      setMessage(error instanceof ImageUploadError ? error.code : "uploadError");
    } finally {
      setActive(null);
    }
  }

  async function generate(retry = false) {
    if (retry ? !preview : !source) return;
    setActive("generating");
    setMessage(undefined);
    setPreview(undefined);
    try {
      const response = await fetch(endpoint, {
        method: retry ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(retry ? { region, id: preview?.id } : { region, ...source }),
        signal: AbortSignal.timeout(25_000),
      });
      if (response.status === 429) {
        const error: { code?: string } = await response.json().catch(() => ({}));
        if (error.code === "daily_limit") { setMessage("dailyLimit"); return; }
      }
      if (!response.ok) { setMessage("previewError"); return; }
      const data: State = await response.json();
      setPreview(data.preview);
    } catch {
      setMessage("previewError");
    } finally {
      setActive(null);
    }
  }

  const busy = active !== null;
  const status = active === "uploading" ? t("uploading")
    : active === "generating" || pendingId ? t("generating") : null;

  return (
    <section className="grid min-w-0 gap-5" aria-labelledby="customize-heading">
      <div>
        <h1 id="customize-heading">{t("heading")}</h1>
        <p className="max-w-prose text-muted-foreground">{t("intro")}</p>
      </div>
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-2">
        <div className={resultClass + " grid gap-4"}>
          <h2 className="text-2xl">{t("source")}</h2>
          <div className="flex flex-wrap gap-3">
            <Button type="button" variant="outline" aria-expanded={showSamples} aria-controls="customize-samples"
              disabled={active === "uploading" || active === "generating"} onClick={() => setShowSamples(!showSamples)}>
              {t("pick")}
            </Button>
            {region !== "cn" && <>
              <input ref={input} type="file" hidden accept={[...acceptedTypes, ".heic", ".heif"].join(",")}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void chooseUpload(file);
                }} />
              <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>{t("upload")}</Button>
            </>}
          </div>
          {region !== "cn" && <p className="text-sm text-muted-foreground">{t("guidance")}</p>}
          <div id="customize-samples" hidden={!showSamples}>
            <div className="grid gap-3 sm:grid-cols-2">
              {samples.map((sample) => (
                <button type="button" key={sample.sampleId} aria-pressed={source?.id === sample.sampleId}
                  className="grid min-w-0 cursor-pointer overflow-hidden rounded-sm border border-border bg-surface text-start aria-pressed:bg-accent"
                  disabled={busy} onClick={() => {
                    setSource({ source: "sample", id: sample.sampleId });
                    setPreview(undefined);
                    setMessage(undefined);
                  }}>
                  <div className="relative aspect-video">
                    <Image src={sample.imageRoute} alt="" fill unoptimized className="object-cover" sizes="(max-width: 640px) 90vw, 220px" />
                  </div>
                  <bdi className="px-3 py-2">{sample.title}</bdi>
                </button>
              ))}
            </div>
            {samples.length === 0 && <p>{t("samplesUnavailable")}</p>}
          </div>
          {source?.source === "upload" && (
            <p className="wrap-anywhere text-sm text-muted-foreground">{t("selected")}{uploadName && <> <bdi>{uploadName}</bdi></>}</p>
          )}
          <div>
            <Button type="button"
              disabled={busy || Boolean(pendingId) || !source}
              onClick={() => void generate()}>{t("create")}</Button>
          </div>
        </div>

        <div className={resultClass + " grid gap-3"}>
          <h2 className="text-2xl">{t("result")}</h2>
          {status && <p role="status">{status}</p>}
          {message && <p role="alert">{t(message)}</p>}
          {preview?.state === "failed" && <>
            <p role="alert">{t("previewError")}</p>
            <div>
              <Button type="button" variant="outline" disabled={busy || preview.attempts >= 3} onClick={() => void generate(true)}>
                {t("retry")}
              </Button>
            </div>
          </>}
          {preview?.state === "uncertain" && <p role="status">{t("uncertain")}</p>}
          {preview?.state === "rejected" && <p role="alert">{t("rejected")}</p>}
          {preview?.state === "ready" && preview.imageRoute && <>
            <figure className="grid gap-2">
              <div className="relative aspect-video overflow-hidden rounded-sm bg-muted">
                {/* Keep the authenticated snapshot route stable across deployments. */}
                <Image src={preview.imageRoute} overrideSrc={preview.imageRoute} alt={t("description")} fill unoptimized
                  className="object-contain" sizes="(max-width: 1024px) 90vw, 600px" />
              </div>
              <figcaption className="text-sm text-muted-foreground">{t("description")}</figcaption>
            </figure>
            <div><Button asChild><Link prefetch={false} href={"/" + region + "/checkout?previewId=" + preview.id}>{t("order")}</Link></Button></div>
          </>}
          {!status && !message && !preview && <p className="text-muted-foreground">{t("empty")}</p>}
        </div>
      </div>
    </section>
  );
}
