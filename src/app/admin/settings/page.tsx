import { requireStaff } from "@/features/admin/access";
import { Workspace } from "@/features/admin/components/layout";
import { GeneralForm, PriceForm, ShippingForm, WeightForm } from "@/features/admin/components/settings-form";
import { settingsFor } from "@/features/admin/settings";

export default async function SettingsPage() {
  const config = await settingsFor(await requireStaff());
  const usRate = config.shippingRates.US;
  return <Workspace title="Settings">
    {typeof usRate === "number" && <section aria-label="US shipping rate" className="max-w-sm space-y-3">
      <h2 className="text-xl font-semibold">US shipping rate</h2>
      <ShippingForm country="US" initial={usRate} />
    </section>}
    <details className="rounded border p-4">
      <summary className="cursor-pointer font-semibold">General settings</summary>
      <div className="pt-4"><GeneralForm config={config} /></div>
    </details>
    <details className="rounded border p-4">
      <summary className="cursor-pointer font-semibold">Shipping rates</summary>
      <p className="mt-3 text-sm">Example rates</p>
      <div className="grid gap-5 pt-4 sm:grid-cols-2">
        {Object.entries(config.shippingRates).filter(([country]) => country !== "US").map(([country, rate]) =>
          <ShippingForm key={country} country={country} initial={rate} />)}
      </div>
    </details>
    <details className="rounded border p-4">
      <summary className="cursor-pointer font-semibold">Example weights and prices</summary>
      <div className="grid gap-5 pt-4 sm:grid-cols-2">
        {config.weights.map((item) => <WeightForm key={item.category} item={item} />)}
        {config.prices.map((item) => <PriceForm key={item.product_slug + "/" + item.size} item={item} />)}
      </div>
    </details>
  </Workspace>;
}
