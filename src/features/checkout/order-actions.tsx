"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function LookupAction({ token }: { token: string }) {
  const t = useTranslations("checkout");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function lookup() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/orders/lookup/redeem", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }),
      });
      if (!response.ok) {
        setMessage(response.status === 404 ? t("notFound") : t("error"));
        return;
      }
      const order = await response.json();
      router.replace("/" + order.region + "/orders/" + order.id);
    } catch {
      setMessage(t("error"));
    } finally {
      setBusy(false);
    }
  }
  return <>
    <Button type="button" disabled={busy} onClick={lookup}>{t("lookup")}</Button>
    {message && <p role="alert">{message}</p>}
  </>;
}

export function OrderStatus({ id, initialState, version, canCancel }: {
  id: string; initialState: string; version: number; canCancel: boolean;
}) {
  const t = useTranslations("checkout");
  const router = useRouter();
  const [state, setState] = useState(initialState);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function cancel() {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch("/api/orders/" + id + "/cancel", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedVersion: version }),
      });
      if (!response.ok) {
        setFailed(true);
        if (response.status === 409) router.refresh();
        return;
      }
      const order = await response.json();
      setState(order.state);
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return <div className="grid gap-3">
    <p role="status"><bdi className="break-words">{state.replaceAll("_", " ")}</bdi></p>
    {canCancel && state !== "cancelled" && <div>
      <Button type="button" variant="outline" disabled={busy} onClick={cancel}>{t("cancel")}</Button>
    </div>}
    {failed && <p role="alert">{t("error")}</p>}
  </div>;
}
