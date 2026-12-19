import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { regionKey } from "@/lib/contracts";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";
import { checkoutCopy } from "@/features/checkout/copy";
import { lookupToken } from "@/features/checkout/input";
import { availableLookup } from "@/features/checkout/lookup";
import { LookupAction } from "@/features/checkout/order-actions";
import { available } from "@/features/checkout/session";

export const metadata = { referrer: "no-referrer" as const };

export default async function LookupPage({ params, searchParams }: {
  params: Promise<{ region: string }>; searchParams: Promise<{ token?: string }>;
}) {
  const region = regionKey.safeParse((await params).region);
  if (!region.success) notFound();
  const { t } = await checkoutCopy(region.data);
  const token = lookupToken.safeParse((await searchParams).token);
  const order = available() && token.success && await rateLimit("checkout-lookup-view", clientIp(await headers()), 120)
    ? await availableLookup(token.data) : null;
  if (!token.success || order?.region !== region.data) return <h1>{t("notFound")}</h1>;
  return <>
    <h1>{t("orders")}</h1>
    <LookupAction token={token.data} />
  </>;
}
