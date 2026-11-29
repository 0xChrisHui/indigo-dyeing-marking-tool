"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { contactLimits } from "./contact-input";

type Feedback = "contactReceived" | "contactInvalid" | "contactLimited" | "contactUnavailable";

export function ContactForm({ enabled }: { enabled: boolean }) {
  const t = useTranslations("storefront");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pending, setPending] = useState(false);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled || pending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setPending(true);
    setFeedback(null);
    try {
      const response = await fetch("/cn/contact/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: fields.get("email"), message: fields.get("message") }),
      });
      switch (response.status) {
        case 201:
          form.reset();
          setFeedback("contactReceived");
          break;
        case 400:
        case 413:
          setFeedback("contactInvalid");
          break;
        case 429:
          setFeedback("contactLimited");
          break;
        default:
          setFeedback("contactUnavailable");
      }
    } catch {
      setFeedback("contactUnavailable");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={send} method="post" action="/cn/contact/message" className="grid max-w-lg gap-4">
      <label className="grid gap-1">
        <span>{t("email")}</span>
        <input className="w-full rounded border border-border bg-surface p-2" name="email" type="email"
          autoComplete="email" dir="ltr" required maxLength={contactLimits.email} />
      </label>
      <label className="grid gap-1">
        <span>{t("message")}</span>
        <textarea className="w-full rounded border border-border bg-surface p-2" name="message" dir="auto"
          rows={5} required maxLength={contactLimits.message} />
      </label>
      <div><Button disabled={!enabled || pending} type="submit">{t("send")}</Button></div>
      {feedback && <p role={feedback === "contactReceived" ? "status" : "alert"}>{t(feedback)}</p>}
      {!enabled && <p className="text-muted-foreground">{t("contactUnavailable")}</p>}
    </form>
  );
}
