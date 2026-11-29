"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { locale, regionKey } from "@/lib/contracts";
import { needsBackTranslation } from "./model";
import type { libraryCopy } from "./copy";

const api = "/api/admin/library/";
const field = "block w-full min-w-0 rounded border border-border bg-surface p-2";
const regions = { eu: "Europe", us: "United States", latam: "Latin America", me: "Middle East", cn: "China", global: "Global" };
const languages = { en: "English", es: "Spanish", ar: "Arabic", zh: "Simplified Chinese", "zh-Hant": "Traditional Chinese" };
const types = { sellingPoint: "Selling point", tagline: "Tagline", caption: "Caption" };
const statuses = { approved: "Approved", draft: "Draft", withdrawn: "Withdrawn" };
const sources: Readonly<Record<string, string>> = { fixture: "Example", generated: "Generated example", upload: "Upload", upload_mock: "Example upload" };
const errors: Readonly<Record<string, string>> = {
  banned_prompt: "Rewrite the prompt without banned terms.",
  duplicate_topic: "This topic already has a sample for this region and week.",
  back_translation_required: "Confirm the Chinese back translation before publishing.",
  selling_points_required: "Pending selling points. Approve a selling point for this region before publishing.",
  invalid_upload: "The upload could not be verified. Choose a JPEG, PNG, or WebP image up to 15 MB.",
  invalid_transition: "The entry changed. Refresh and try again.",
  invalid_input: "Check the fields and try again.",
};

type Sample = {
  id: string; title: string; status: keyof typeof statuses; source: string; region: keyof typeof regions;
  createdAt: string; reviewer: string | null; approvedAt: string | undefined;
};

async function send(path: string, input?: unknown) {
  const response = await fetch(api + path, {
    method: "POST",
    ...(input === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }),
  });
  if (response.ok) return response;
  const result = z.object({ code: z.string() }).safeParse(await response.json().catch(() => null));
  throw new Error((result.success && errors[result.data.code]) || "The library could not save the change. Try again.");
}

function RegionSelect({ all = false }: { all?: boolean }) {
  return <label>Region
    <select className={field} name="region" defaultValue={all ? "" : "eu"}>
      {all && <option value="">All regions</option>}
      {regionKey.options.map((region) => <option value={region} key={region}>{regions[region]}</option>)}
    </select>
  </label>;
}

export function LibraryConsole({ samples, copy, terms }: { samples: Sample[] } & Awaited<ReturnType<typeof libraryCopy>>) {
  const router = useRouter();
  const [showSampleForm, setShowSampleForm] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const uploadRetry = useRef<{ fingerprint: string; key: string } | null>(null);

  async function perform(operation: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage("");
    try {
      await operation();
      setMessage(success);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The library could not save the change.");
    } finally {
      setBusy(false);
    }
  }

  function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void perform(async () => {
      const file = form.get("image");
      if (!(file instanceof File) || !file.size || file.size > 15 * 1024 * 1024 ||
          !["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error(errors.invalid_upload);
      const fingerprint = [file.name, file.type, file.size, file.lastModified].join(":");
      const retry = uploadRetry.current?.fingerprint === fingerprint ? uploadRetry.current : null;
      const key = retry?.key ?? crypto.randomUUID();
      uploadRetry.current = { fingerprint, key };
      const response = await send("uploads/intent", { key, bytes: file.size, contentType: file.type });
      const intent = z.object({
        id: z.uuid(), pathname: z.string(), mode: z.enum(["blob", "mock"]), status: z.enum(["intent", "ready", "withdrawn"]),
      }).parse(await response.json());
      if (intent.status !== "ready") {
        const completed = retry && intent.mode === "blob" && await send("uploads/complete", intent.id).catch(() => null);
        if (!completed) {
          if (intent.mode === "blob") {
            await upload(intent.pathname, file, {
              access: "private", handleUploadUrl: api + "uploads/token", clientPayload: intent.id, multipart: true,
            }).catch(() => { throw new Error(errors.invalid_upload); });
          }
          await send("uploads/complete", intent.id);
        }
      }
      await send("samples", { title: form.get("title"), topic: form.get("topic"), region: form.get("region"), uploadId: intent.id });
      uploadRetry.current = null;
      setShowSampleForm(false);
    }, "Draft saved.");
  }

  function submit(event: FormEvent<HTMLFormElement>, path: string, success: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = Object.fromEntries(new FormData(form));
    if (input.backTranslation === "") delete input.backTranslation;
    void perform(async () => {
      await send(path, { ...input, region: input.region || null });
      form.reset();
    }, success);
  }

  return (
    <div className="grid gap-8 wrap-break-word">
      <p role="status" className="sticky top-0 z-10 bg-background">{message}</p>
      <section aria-labelledby="sample-heading" className="grid gap-4">
        <h2 id="sample-heading">Sample library</h2>
        <div>
          <Button type="button" onClick={() => setShowSampleForm(!showSampleForm)} aria-expanded={showSampleForm}>
            New sample
          </Button>
        </div>
        {showSampleForm && (
          <form onSubmit={saveDraft} className="card grid gap-3">
            <label>Title<input className={field} name="title" maxLength={150} required /></label>
            <label>Topic<input className={field} name="topic" defaultValue="general" maxLength={80} required /></label>
            <RegionSelect />
            <label>Image<input className={field} name="image" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
            <div><Button type="submit" disabled={busy}>Save draft</Button></div>
          </form>
        )}
        <table className="w-full table-fixed border-collapse text-start">
          <caption className="sr-only">Samples and review status</caption>
          <thead><tr>
            <th scope="col" className="w-2/5 text-start">Sample</th>
            <th scope="col" className="w-1/4 text-start">Status</th>
            <th scope="col" className="w-1/3 text-start">Actions</th>
          </tr></thead>
          <tbody>
            {samples.map((sample) => (
              <tr key={sample.id} className="border-t border-border align-top">
                <th scope="row" className="py-3 pe-2 text-start font-normal">
                  {sample.status === "withdrawn" ? sample.title :
                    <a className="font-semibold underline" href={api + "samples/" + sample.id + "/image"}>{sample.title}</a>}
                  <p>{regions[sample.region]} · {sources[sample.source] ?? sample.source}</p>
                  <p><time dateTime={sample.createdAt}>{sample.createdAt}</time></p>
                  {sample.reviewer && <p>Review: {sample.reviewer} · {sample.approvedAt}</p>}
                </th>
                <td className="py-3 pe-1">{statuses[sample.status]}</td>
                <td className="py-3">
                  {sample.status === "draft" && <Button variant="outline" disabled={busy}
                    onClick={() => void perform(() => send("samples/" + sample.id + "/approve"), "Sample approved.")}>Approve</Button>}
                  {sample.status === "approved" && sample.id !== "fixture-rings" && <Button variant="outline" disabled={busy}
                    onClick={() => void perform(() => send("samples/" + sample.id + "/withdraw"), "Sample withdrawn.")}>Withdraw</Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {samples.length === 0 && <p>No samples in the library.</p>}
        <form aria-label="Generate sample" className="card grid gap-3"
          onSubmit={(event) => submit(event, "generate", "Example generation queued for review.")}>
          <h3>Generate sample</h3>
          <label>Prompt<textarea className={field} name="prompt" rows={3} maxLength={2000} required /></label>
          <label>Topic<input className={field} name="topic" defaultValue="general" maxLength={80} required /></label>
          <RegionSelect />
          <div><Button type="submit" disabled={busy}>Queue generation</Button></div>
        </form>
      </section>
      <section aria-labelledby="copy-heading" className="grid gap-4">
        <h2 id="copy-heading">Regional copy</h2>
        <form aria-label="Add copy draft" className="card grid gap-3"
          onSubmit={(event) => submit(event, "copy", "Copy draft saved.")}>
          <RegionSelect />
          <label>Language<select className={field} name="locale">
            {locale.options.map((language) => <option value={language} key={language}>{languages[language]}</option>)}
          </select></label>
          <label>Type<select className={field} name="type">
            {Object.entries(types).map(([value, name]) => <option value={value} key={value}>{name}</option>)}
          </select></label>
          <label>Copy<textarea className={field} name="text" rows={3} maxLength={2000} required /></label>
          <label>Source<input className={field} name="source" maxLength={300} required /></label>
          <label>Chinese back translation<textarea className={field} name="backTranslation" rows={3} maxLength={2000} /></label>
          <div><Button type="submit" disabled={busy}>Save copy draft</Button></div>
        </form>
        {copy.map((entry) => (
          <article key={entry.snippetId} className="card grid gap-2">
            <h3>{types[entry.type]} · {regions[entry.regionKey]} · {languages[entry.locale]}</h3>
            <p lang={entry.locale} dir={entry.locale === "ar" ? "rtl" : undefined}>{entry.text}</p>
            <p>Source: {entry.source} · {statuses[entry.status]}</p>
            {entry.status === "draft" && entry.type !== "sellingPoint" &&
              !copy.some((point) => point.type === "sellingPoint" && point.regionKey === entry.regionKey && point.status === "approved")
              && <p>Pending selling points</p>}
            {needsBackTranslation(entry.locale) &&
              <p>Chinese back translation: {entry.backTranslation ?? "Pending"} · {entry.backTranslationConfirmed ? "Confirmed" : "Awaiting confirmation"}</p>}
            <div className="flex flex-wrap gap-2">
              {entry.status === "draft" && entry.backTranslation && !entry.backTranslationConfirmed && needsBackTranslation(entry.locale) &&
                <Button variant="outline" disabled={busy} onClick={() =>
                  void perform(() => send("copy/" + entry.snippetId + "/confirm"), "Back translation confirmed.")}>Confirm back translation</Button>}
              {entry.status === "draft" && <Button variant="outline" disabled={busy} onClick={() =>
                void perform(() => send("copy/" + entry.snippetId + "/publish"), "Copy marked ready to publish.")}>Mark ready to publish</Button>}
              {entry.status === "approved" && <Button variant="outline" disabled={busy} onClick={() =>
                void perform(() => send("copy/" + entry.snippetId + "/withdraw"), "Copy withdrawn.")}>Withdraw copy</Button>}
            </div>
          </article>
        ))}
      </section>
      <section aria-labelledby="terms-heading" className="grid gap-4">
        <h2 id="terms-heading">Banned terms</h2>
        <form aria-label="Add banned term" className="card grid gap-3"
          onSubmit={(event) => submit(event, "banned-terms", "Banned term enabled.")}>
          <label>Term<input className={field} name="term" maxLength={100} required /></label>
          <RegionSelect all />
          <div><Button type="submit" disabled={busy}>Enable term</Button></div>
        </form>
        <ul className="grid gap-2">
          {terms.map((term) => <li key={term.id} className="flex flex-wrap items-center gap-2">
            <span>{term.term} · {term.region ? regions[term.region] : "All regions"} · {term.active ? "Active" : "Inactive"}</span>
            {term.active && <Button variant="outline" disabled={busy} onClick={() =>
              void perform(() => send("banned-terms/" + term.id + "/disable"), "Banned term disabled.")}>Disable term</Button>}
          </li>)}
        </ul>
      </section>
    </div>
  );
}
