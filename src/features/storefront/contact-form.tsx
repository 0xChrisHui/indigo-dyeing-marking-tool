"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { messageMaxLength } from "./contact-input";

type Result = "sent" | "invalid" | "limited" | "unavailable";

export function ContactForm() {
  const t = useTranslations("storefront");
  const [result, setResult] = useState<Result>();
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setSending(true);
    setResult(undefined);
    try {
      const response = await fetch("/cn/contact/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: fields.get("email"), message: fields.get("message") }),
      });
      switch (response.status) {
        case 201:
          form.reset();
          setResult("sent");
          break;
        case 400:
          setResult("invalid");
          break;
        case 429:
          setResult("limited");
          break;
        default:
          setResult("unavailable");
      }
    } catch {
      setResult("unavailable");
    } finally {
      setSending(false);
    }
  }

  return (
    <form action="/cn/contact/message" method="post" className="card grid gap-4 rounded-md" onSubmit={submit}>
      <label className="grid gap-1">
        <span>{t("email")}</span>
        <input dir="ltr" name="email" type="email" autoComplete="email" maxLength={254} required className="min-w-0 rounded border border-border px-3 py-2" />
      </label>
      <label className="grid gap-1">
        <span>{t("message")}</span>
        <textarea dir="auto" name="message" rows={5} maxLength={messageMaxLength} required className="min-w-0 rounded border border-border px-3 py-2" />
      </label>
      <div><Button type="submit" disabled={sending}>{t(sending ? "sending" : "send")}</Button></div>
      {result && <p role={result === "sent" ? "status" : "alert"}>{t(result)}</p>}
    </form>
  );
}
