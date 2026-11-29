import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { z } from "zod";
import { regionKey, type RegionKey } from "@/lib/contracts";
import { withDatabase } from "@/lib/db/server";
import { checkoutCopy } from "@/features/checkout/copy";
import { CheckoutForm } from "@/features/checkout/checkout-form";
import { readFixture } from "@/features/checkout/fixture-config";
import { configuredPrices, priceOptions } from "@/features/checkout/prices";
import { available, currentSession } from "@/features/checkout/session";
import { destinationCountries } from "@/features/checkout/shipping";
import { system } from "@/features/checkout/store";

const defaultDestinations: Partial<Record<RegionKey, string>> = { eu: "DE", latam: "MX", me: "AE" };

export default async function CheckoutPage({ params, searchParams }: {
  params: Promise<{ region: string }>; searchParams: Promise<{ previewId?: string }>;
}) {
  const region = regionKey.safeParse((await params).region);
  if (!region.success) notFound();
  const { locale, t } = await checkoutCopy(region.data);
  const canOrder = available();
  const session = await currentSession();
  const data = canOrder ? await withDatabase(system, async (db) => ({
    fixture: await readFixture(db, session.run?.runId),
    countries: await destinationCountries(db),
    prices: await configuredPrices(db),
  })) : { fixture: null, countries: [], prices: priceOptions() };
  const preview = z.uuid().safeParse((await searchParams).previewId).data;
  const previewId = session.run && session.owner === session.run.owner ? data.fixture?.preview : session.owner ? preview : undefined;
  const cart = data.fixture?.cart ?? randomUUID();
  const defaultCountry = defaultDestinations[region.data] ?? "US";
  const countryNames = new Intl.DisplayNames(locale, { type: "region" });
  const destinations = Array.from(new Set([defaultCountry, ...data.countries, "AQ", "MO", "TW"]),
    (code) => ({ code, label: countryNames.of(code) ?? code }));

  return <>
    <h1>{t("title")}</h1>
    <CheckoutForm region={region.data} canOrder={canOrder} cart={cart} previewId={previewId}
      defaultCountry={defaultCountry} destinations={destinations} prices={data.prices} />
  </>;
}
