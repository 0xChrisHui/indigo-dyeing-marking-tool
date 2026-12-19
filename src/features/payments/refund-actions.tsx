"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function RefundActions({ id, status }: { id: string; status: "pending_approval" | "awaiting_signature" | "refunded" }) {
  const router = useRouter();
  const t = useTranslations("payments");
  const [hash, setHash] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function update(action: "approve" | "complete") {
    setError(false);
    setBusy(true);
    try {
      const response = await fetch("/api/payments/crypto/refunds/" + id + "/" + action, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "complete" ? { hash } : {}),
      });
      if (!response.ok) throw new Error("Refund update failed.");
      router.refresh();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return <>
    {status === "pending_approval" && <Button type="button" disabled={busy} onClick={() => void update("approve")}>{t("approveRefund")}</Button>}
    {status === "awaiting_signature" && <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault();
      void update("complete");
    }}>
      <label className="grid gap-1">
        {t("hash")}
        <input className="min-h-11 min-w-0 rounded-md border border-border bg-surface px-3" dir="ltr"
          spellCheck={false} autoComplete="off" maxLength={66} value={hash} onChange={(event) => setHash(event.target.value)} />
      </label>
      <Button type="submit" disabled={busy || !hash.trim()}>{t("submit")}</Button>
    </form>}
    {error && <p role="alert">{t("refundError")}</p>}
  </>;
}
