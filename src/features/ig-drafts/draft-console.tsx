"use client";

import { type MouseEvent, useState } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import type { Draft } from "./model";
import labels from "./messages/en.json";

const base = "/api/admin/instagram/drafts";

export function DraftConsole({ drafts, queued }: { drafts: Draft[]; queued: boolean }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(queued ? labels.queued : "");
  const [statuses, setStatuses] = useState<Partial<Record<string, Draft["status"]>>>({});

  async function act(id: string, action: "approve" | "download" | "register") {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(base + "/" + id + "/" + action, {
        method: action === "download" ? "GET" : "POST",
        cache: "no-store",
      });
      if (!response.ok) {
        const error: { code?: string } = await response.json().catch(() => ({}));
        setNotice(error.code === "already_registered" ? labels.alreadyRegistered :
          error.code === "daily_limit" ? labels.dailyLimit :
            error.code === "content_unavailable" ? labels.contentUnavailable : labels.requestFailed);
        return;
      }
      if (action === "download") {
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        link.href = url;
        link.download = "instagram-" + id + ".zip";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      const status = { approve: "approved", download: "exported", register: "published" } as const;
      const next = status[action];
      setStatuses((previous) => ({ ...previous, [id]: next }));
      setNotice(action === "download" ? labels.exported : labels.status[next]);
    } catch {
      setNotice(labels.requestFailed);
    } finally {
      setBusy(false);
    }
  }

  function download(event: MouseEvent<HTMLAnchorElement>, id: string) {
    event.preventDefault();
    void act(id, "download");
  }

  return (
    <section className="mx-auto grid max-w-5xl gap-6 px-4 py-8" aria-labelledby="instagram-heading">
      <header className="grid gap-3">
        <h1 id="instagram-heading" className="text-3xl font-semibold">Instagram</h1>
        <form method="post" action={base + "/generate"}><Button type="submit" disabled={busy}>{labels.generate}</Button></form>
        <p role="status">{notice}</p>
      </header>
      {drafts.length === 0 ? <p>{labels.empty}</p> : (
        <table className="w-full table-fixed border-collapse text-start">
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="w-3/5 px-2 py-3 text-start">{labels.draft}</th>
              <th scope="col" className="px-2 py-3 text-start">{labels.review}</th>
            </tr>
          </thead>
          <tbody>
            {drafts.map((draft, index) => {
              const status = statuses[draft.id] ?? draft.status;
              return (
                <tr key={draft.id} className="border-b border-border align-top">
                  <td className="px-2 py-4">
                    <div className="grid gap-2">
                      {draft.imageAvailable && (
                        <div className="relative aspect-video w-full max-w-36">
                          <Image src={base + "/" + draft.id + "/image"} alt={labels.sampleImage} fill unoptimized
                            loading={index === 0 ? "eager" : "lazy"} className="rounded-md object-contain object-left" />
                        </div>
                      )}
                      <p className="whitespace-pre-wrap wrap-anywhere" dir="auto">{draft.caption}</p>
                      <p className="wrap-anywhere text-sm">{draft.id}</p>
                    </div>
                  </td>
                  <td className="px-2 py-4">
                    <div className="grid gap-3">
                      <p>{labels.status[status]}</p>
                      {!draft.ready && status === "pending" && <p>{labels.contentUnavailable}</p>}
                      {draft.ready && status === "pending" && (
                        <div><Button disabled={busy} onClick={() => void act(draft.id, "approve")}>{labels.approve}</Button></div>
                      )}
                      {draft.ready && status === "approved" && (
                        <div><Button asChild variant="outline">
                          <a href={base + "/" + draft.id + "/download"} aria-disabled={busy} onClick={(event) => download(event, draft.id)}>{labels.download}</a>
                        </Button></div>
                      )}
                      {draft.ready && status === "exported" && (
                        <div><Button disabled={busy} variant="outline"
                          onClick={() => void act(draft.id, "register")}>{labels.register}</Button></div>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
