"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { button, field } from "./controls";

export function SettingsForm({ path, children, makePatch }: {
  path: string; children: ReactNode; makePatch: (form: FormData) => object;
}) {
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setPending(true);
    try {
      const response = await fetch(path, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(makePatch(values)),
      });
      setStatus(response.ok ? "Settings saved." : "Could not save settings.");
    } catch { setStatus("Could not save settings."); }
    finally { setPending(false); }
  }
  return <form onSubmit={save} className="space-y-3">
    {children}
    <button className={button} disabled={pending}>Save settings</button>
    <p role="status">{status}</p>
  </form>;
}

export function ShippingForm({ country, initial }: { country: string; initial: number }) {
  return <SettingsForm path={"/api/admin/settings/shipping-rates/" + country}
    makePatch={(data) => ({ centsPerKg: Number(data.get("centsPerKg")) })}>
    <label className="block">{country} shipping cents per kg
      <input className={field} name="centsPerKg" type="number" min={0} max={100000000} required defaultValue={initial} />
    </label>
  </SettingsForm>;
}

const numbers = [
  ["cnShippingFlat", "China shipping flat rate (cents)", 1, 0],
  ["domesticCentsPerKg", "International domestic leg (cents per kg)", 1, 0],
  ["usdToCny", "USD to CNY exchange rate", "any", 0.0001],
  ["ricePerCny", "Rice points per CNY", "any", 0.0001],
  ["riceDemoAmount", "Rice DEMO amount", 1, 1],
  ["pauseDays", "Pause duration (days)", 1, 0],
] as const;
type General = Record<(typeof numbers)[number][0], number> & { pauseEnabled: boolean };

export function GeneralForm({ config }: { config: General }) {
  return <SettingsForm path="/api/admin/settings" makePatch={(data) => ({
    ...Object.fromEntries(numbers.map(([key]) => [key, Number(data.get(key))])),
    pauseEnabled: data.get("pauseEnabled") === "on",
  })}>
    <div className="grid gap-4 sm:grid-cols-2">
      {numbers.map(([key, label, step, min]) => <label key={key} className="block">{label}
        <input type="number" className={field} step={step} min={min} name={key} defaultValue={config[key]} required />
      </label>)}
      <label className="flex items-center gap-2"><input type="checkbox" name="pauseEnabled" defaultChecked={config.pauseEnabled} />
        Pause new orders</label>
    </div>
  </SettingsForm>;
}

export function WeightForm({ item }: { item: { category: string; grams: number } }) {
  return <SettingsForm path="/api/admin/settings" makePatch={(data) => ({
    weight: { category: item.category, grams: Number(data.get("grams")) },
  })}>
    <label className="block">{item.category} weight (grams)
      <input name="grams" className={field} type="number" min={1} defaultValue={item.grams} required />
    </label>
  </SettingsForm>;
}

export function PriceForm({ item }: { item: { product_slug: string; size: string; cny_cents: number | null } }) {
  return <SettingsForm path="/api/admin/settings" makePatch={(data) => ({
    price: { product: item.product_slug, size: item.size, cnyCents: Number(data.get("cnyCents")) },
  })}>
    <label className="block">{item.product_slug} · {item.size} price (CNY cents)
      <input name="cnyCents" className={field} type="number" min={0} defaultValue={item.cny_cents ?? ""} required />
    </label>
  </SettingsForm>;
}
