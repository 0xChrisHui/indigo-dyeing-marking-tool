"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import type { RegionKey } from "@/lib/contracts";
import type { FailureCode, Preview } from "./playground-api";
import { acceptAttribute, maxAttempts } from "./playground-data";

export type PlaygroundItem = {
  id: string; sourceSrc: string; indigoSrc: string; sourceAlt: string; indigoAlt: string; motif: string; price: string;
  credit: string; creditUrl?: string;
};
export type PlaygroundCopy = {
  group: string; upload: string; uploadSoon: string; unavailable: string; another: string; yours: string;
  resultAlt: string; disclaimer: string; full: string; uploading: string; generating: string; generatingHint: string;
  slow: string; cancel: string; retry: string; ready: string; errors: Record<FailureCode | "uncertain" | "rejected" | "failedFinal", string>;
};

type Job =
  | { phase: "idle" }
  | { phase: "uploading" }
  | { phase: "generating"; slow: boolean }
  | { phase: "ready"; imageRoute: string }
  | { phase: "failed"; attempts: number }
  | { phase: "uncertain" }
  | { phase: "rejected" }
  | { phase: "error"; code: FailureCode; resumable: boolean };

const tileSizes = "(min-width: 74rem) 14rem, (min-width: 64rem) 20vw, 33vw";
const stageSizes = "(min-width: 74rem) 44rem, (min-width: 64rem) 60vw, 100vw";
const knownCodes: readonly string[] = ["heic", "format", "size", "limit", "uploadError", "dailyLimit", "previewError", "timeout"];
// The API module (and the Blob client behind it) is only fetched when someone actually uploads.
const loadApi = () => import("./playground-api");

function codeOf(error: unknown): FailureCode {
  const code = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;
  return typeof code === "string" && knownCodes.includes(code) ? (code as FailureCode) : "previewError";
}

function PlusIcon() {
  return (
    <svg className="pg-plus" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function PlaygroundClient({ region, items, copy, price, uploadEnabled }: {
  region: RegionKey; items: PlaygroundItem[]; copy: PlaygroundCopy; price: string; uploadEnabled: boolean;
}) {
  const uploadSlot = items.length;
  const [selected, setSelected] = useState(0);
  const [job, setJob] = useState<Job>({ phase: "idle" });
  const [announce, setAnnounce] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const ids = useRef<{ upload?: string; preview?: string }>({});
  const lastSample = useRef(0);
  const viewingUpload = selected === uploadSlot;
  const busy = job.phase === "uploading" || job.phase === "generating";

  useEffect(() => () => controller.current?.abort(), []);

  function show(slot: number) {
    if (slot === uploadSlot && !viewingUpload) lastSample.current = selected;
    setSelected(slot);
  }

  function finish(preview: Preview) {
    ids.current.preview = preview.id;
    if (preview.state === "ready" && preview.imageRoute) {
      setJob({ phase: "ready", imageRoute: preview.imageRoute });
      setAnnounce(copy.ready);
    } else if (preview.state === "failed") setJob({ phase: "failed", attempts: preview.attempts });
    else if (preview.state === "uncertain") setJob({ phase: "uncertain" });
    else if (preview.state === "rejected") setJob({ phase: "rejected" });
    else setJob({ phase: "error", code: "previewError", resumable: true });
  }

  async function run(task: (api: Awaited<ReturnType<typeof loadApi>>, signal: AbortSignal) => Promise<void>) {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setAnnounce("");
    try {
      await task(await loadApi(), current.signal);
    } catch (error) {
      if (!current.signal.aborted) {
        setJob({ phase: "error", code: codeOf(error), resumable: Boolean(ids.current.upload || ids.current.preview) });
      }
    }
  }

  async function settle(api: Awaited<ReturnType<typeof loadApi>>, signal: AbortSignal, preview: Preview) {
    ids.current.preview = preview.id;
    if (preview.state !== "pending") return finish(preview);
    setJob({ phase: "generating", slow: false });
    finish(await api.waitForPreview(region, preview.id, {
      signal, onSlow: () => setJob((now) => now.phase === "generating" ? { ...now, slow: true } : now),
    }));
  }

  function choose(file: File) {
    show(uploadSlot);
    ids.current = {};
    void run(async (api, signal) => {
      const early = api.checkFile(file);
      if (early) throw new api.PlaygroundError(early);
      setJob({ phase: "uploading" });
      ids.current.upload = await api.uploadImage(file, region, signal);
      await settle(api, signal, await api.createPreview(region, ids.current.upload, signal));
    });
  }

  function retry() {
    const { upload, preview } = ids.current;
    setJob({ phase: "generating", slow: false });
    void run(async (api, signal) => {
      if (job.phase === "failed" && preview) await settle(api, signal, await api.retryPreview(region, preview, signal));
      else if (preview) finish(await api.waitForPreview(region, preview, { signal }));
      else if (upload) await settle(api, signal, await api.createPreview(region, upload, signal));
      else throw new Error("Nothing to retry.");
    });
  }

  function cancel() {
    controller.current?.abort();
    ids.current = {};
    setJob({ phase: "idle" });
    setSelected(lastSample.current);
  }

  function pressUpload() {
    if (!uploadEnabled || busy || job.phase === "ready") return show(uploadSlot);
    // Idle, or a finished attempt that did not produce a picture: first press shows the outcome, the next one picks a file.
    if (job.phase === "idle" || viewingUpload) input.current?.click();
    else show(uploadSlot);
  }

  function arrow(event: KeyboardEvent<HTMLDivElement>) {
    const tiles = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-tile]"));
    const at = tiles.findIndex((tile) => tile === document.activeElement);
    if (at < 0) return;
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const steps: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 };
    const target = event.key === "Home" ? 0 : event.key === "End" ? tiles.length - 1
      : event.key in steps ? (at + (steps[event.key] ?? 0) + tiles.length) % tiles.length : -1;
    if (target < 0) return;
    event.preventDefault();
    tiles[target]?.focus();
  }

  const active = items[selected];
  const uploadHint = !uploadEnabled ? copy.unavailable : null;
  const canRetry = job.phase === "failed" ? job.attempts < maxAttempts
    : job.phase === "error" && job.resumable && (job.code === "previewError" || job.code === "timeout");

  function panel() {
    const another = <Button type="button" variant="outline" onClick={() => input.current?.click()}>{copy.another}</Button>;
    const retryButton = canRetry && <Button type="button" onClick={retry}>{copy.retry}</Button>;
    if (!uploadEnabled) {
      return <>
        <PlusIcon />
        <p role="status">{copy.unavailable}</p>
        <div className="pg-actions"><Button asChild variant="outline"><Link prefetch={false} href={`/${region}/customize`}>{copy.full}</Link></Button></div>
      </>;
    }
    if (job.phase === "uploading") {
      return <><span className="pg-spinner" aria-hidden="true" /><p role="status">{copy.uploading}</p></>;
    }
    if (job.phase === "generating") {
      return <>
        <span className="pg-bar" aria-hidden="true" />
        <p role="status">{copy.generating}</p>
        <p className="pg-hint">{job.slow ? copy.slow : copy.generatingHint}</p>
        <div className="pg-actions"><Button type="button" variant="outline" onClick={cancel}>{copy.cancel}</Button></div>
      </>;
    }
    if (job.phase === "uncertain") return <><p role="status">{copy.errors.uncertain}</p><div className="pg-actions">{another}</div></>;
    if (job.phase === "rejected") return <><p role="alert">{copy.errors.rejected}</p><div className="pg-actions">{another}</div></>;
    if (job.phase === "failed" || job.phase === "error") {
      const message = job.phase === "failed" ? (job.attempts < maxAttempts ? copy.errors.previewError : copy.errors.failedFinal) : copy.errors[job.code];
      return <>
        <p role="alert">{message}</p>
        <div className="pg-actions">
          {retryButton}
          {job.phase === "error" && job.code === "timeout"
            ? <Button asChild variant="outline"><Link prefetch={false} href={`/${region}/customize`}>{copy.full}</Link></Button> : null}
          {job.phase === "error" && job.code === "dailyLimit" ? null : another}
        </div>
      </>;
    }
    return <><PlusIcon /><div className="pg-actions">{another}</div></>;
  }

  const uploadStatus = job.phase === "uploading" ? copy.uploading : job.phase === "generating" ? copy.generating : copy.upload;

  return (
    <div className="pg-board" data-view={viewingUpload ? "upload" : "sample"}>
      <input ref={input} type="file" hidden accept={acceptAttribute} tabIndex={-1}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) choose(file);
        }} />

      <div className="pg-frame">
        {items.map((item, index) => (
          <div key={item.id} className="pg-layer pg-contain" data-active={selected === index} aria-hidden={selected !== index}>
            <Image src={item.indigoSrc} alt={item.indigoAlt} width={1200} height={675} sizes={stageSizes}
              loading={index === 0 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : undefined} />
          </div>
        ))}
        {job.phase === "ready" && (
          <div className="pg-layer pg-contain" data-active={viewingUpload} aria-hidden={!viewingUpload}>
            {/* The private snapshot route must stay exactly as the API returned it. */}
            <Image src={job.imageRoute} overrideSrc={job.imageRoute} alt={copy.resultAlt} width={1200} height={675} unoptimized />
          </div>
        )}
        <span key={selected} className="pg-sheen" aria-hidden="true" />
        {viewingUpload && job.phase !== "ready" && <div className="pg-panel">{panel()}</div>}
      </div>

      <div className="pg-info" aria-live="polite" aria-atomic="true">
        {active ? (
          <>
            <p className="pg-name">{active.motif}</p>
            <p className="pg-price"><bdi dir="ltr">{active.price}</bdi></p>
            <p className="pg-note">{copy.disclaimer}</p>
            <p className="pg-credit">
              {active.creditUrl
                ? <a href={active.creditUrl} rel="noopener noreferrer">{active.credit}</a> : active.credit}
            </p>
          </>
        ) : job.phase === "ready" ? (
          <>
            <p className="pg-name">{copy.yours}</p>
            <p className="pg-price"><bdi dir="ltr">{price}</bdi></p>
            <p className="pg-note">{copy.disclaimer}</p>
          </>
        ) : (
          <p className="pg-name">{uploadEnabled ? copy.yours : copy.upload}</p>
        )}
      </div>
      <p className="sr-only" role="status">{announce}</p>

      <div className="pg-tiles" role="group" aria-label={copy.group} onKeyDown={arrow}>
        {items.map((item, index) => (
          <button key={item.id} type="button" className="pg-tile" data-tile aria-pressed={selected === index}
            onClick={() => show(index)}>
            <Image src={item.sourceSrc} alt={item.sourceAlt} width={800} height={800} sizes={tileSizes} loading="lazy" />
          </button>
        ))}
        <button type="button" className="pg-tile pg-upload" data-tile data-phase={job.phase}
          aria-pressed={!uploadEnabled || job.phase !== "idle" ? viewingUpload : undefined}
          aria-describedby={uploadHint ? "playground-upload-hint" : undefined}
          aria-disabled={uploadEnabled ? undefined : true}
          onClick={pressUpload}>
          {job.phase === "ready" ? (
            <>
              <Image src={job.imageRoute} overrideSrc={job.imageRoute} alt={copy.yours} width={1200} height={675} unoptimized />
            </>
          ) : (
            <>
              {busy ? <span className="pg-spinner" aria-hidden="true" /> : <PlusIcon />}
              <span className="pg-upload-text">{uploadStatus}</span>
              {!uploadEnabled && <span className="pg-soon">{copy.uploadSoon}</span>}
            </>
          )}
        </button>
        {uploadHint && <span id="playground-upload-hint" className="sr-only">{uploadHint}</span>}
      </div>
    </div>
  );
}
