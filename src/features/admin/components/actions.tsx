"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { button, field } from "./controls";

export function ShipForm({ id, version }: { id: string; version: number }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [shipped, setShipped] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const response = await fetch("/api/admin/orders/" + id + "/ship", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedVersion: version, carrier: values.get("carrier"), trackingNumber: values.get("trackingNumber") }),
      });
      if (response.ok) { setShipped(true); setMessage("Order shipped."); }
      else if (response.status === 409) {
        const result = await response.json() as { code?: string };
        setMessage(result.code === "version_conflict"
          ? "This order was updated by someone else. Refresh to continue." : "This order cannot be shipped.");
      } else setMessage("Could not ship this order.");
    } catch { setMessage("Could not ship this order."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="grid max-w-lg gap-4">
    <label>Carrier<input name="carrier" className={field} required maxLength={80} /></label>
    <label>Tracking number<input name="trackingNumber" className={field} required maxLength={80} /></label>
    <button className={button} disabled={busy || shipped}>Mark as shipped</button>
    <p role="status">{message}</p>
  </form>;
}

export function RecordAction({ path, label, confirmation }: { path: string; label: string; confirmation?: ReactNode }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  async function change() {
    setBusy(true);
    try {
      const response = await fetch(path, { method: "POST" });
      if (!response.ok) setError("Could not save the change.");
      else { setError(""); setSaved(true); router.refresh(); }
    } catch { setError("Could not save the change."); }
    finally { setBusy(false); }
  }
  if (saved && confirmation) return confirmation;
  return <><button type="button" onClick={change} className={button} disabled={busy}>{label}</button>
    {error && <p role="alert">{error}</p>}</>;
}
