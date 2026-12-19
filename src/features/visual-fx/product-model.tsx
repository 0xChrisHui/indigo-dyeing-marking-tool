import "@google/model-viewer/dist/model-viewer.min.js";
import type { ModelViewerElement } from "@google/model-viewer";
import { useTranslations } from "next-intl";
import { useCallback, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export type ProductModelProps = {
  ready: boolean;
  setStatus: (status: "ready" | "failed") => void;
  model: Blob;
  fallback: ReactNode;
};

export function ProductModel({ ready, setStatus, model, fallback }: ProductModelProps) {
  const t = useTranslations("visual-fx");
  const viewer = useRef<ModelViewerElement>(null);
  const connect = useCallback((node: ModelViewerElement | null) => {
    if (!node) return;
    viewer.current = node;
    let attached = true;
    let source: string | undefined;

    const loaded = () => {
      node.dismissPoster();
      setStatus("ready");
    };
    function failed() { setStatus("failed"); }

    node.addEventListener("before-render", loaded);
    node.addEventListener("error", failed);
    queueMicrotask(() => {
      if (!attached) return;
      source = URL.createObjectURL(model);
      node.src = source;
    });

    return () => {
      attached = false;
      if (source) URL.revokeObjectURL(source);
      node.removeEventListener("before-render", loaded);
      node.removeEventListener("error", failed);
      viewer.current = null;
    };
  }, [model, setStatus]);

  return (
    <>
      <div className="fx-model-frame">
        <model-viewer
          ref={connect}
          className="fx-model rounded-md"
          alt={t("viewer")}
          role="img"
          aria-label={t("viewer")}
          aria-hidden={!ready}
          inert={!ready}
          camera-controls=""
          disable-pan=""
          touch-action="pan-y"
          interaction-prompt="none"
          camera-orbit="22deg 60deg 115%"
          max-camera-orbit="auto 175deg 145%"
          loading="eager"
        >
          {/* The default pan marker can intercept a drag at the centre of the preview. */}
          <span slot="pan-target" className="pointer-events-none" aria-hidden="true" />
        </model-viewer>
        {!ready && <div className="fx-model-placeholder">{fallback}</div>}
      </div>
      {ready && (
        <div className="flex flex-wrap items-end gap-2">
          <Button type="button" variant="outline" onClick={() => viewer.current?.zoom(2)}>{t("zoomIn")}</Button>
          <Button type="button" variant="outline" onClick={() => viewer.current?.zoom(-2)}>{t("zoomOut")}</Button>
          <label className="grid gap-1">
            {t("pattern")}
            <select
              className="min-h-11 rounded-md border border-border bg-surface px-2"
              defaultValue="plain"
              onChange={(event) => {
                if (viewer.current) viewer.current.variantName = event.currentTarget.value;
              }}
            >
              <option value="plain">{t("plain")}</option>
              <option value="waves">{t("waves")}</option>
            </select>
          </label>
        </div>
      )}
    </>
  );
}
