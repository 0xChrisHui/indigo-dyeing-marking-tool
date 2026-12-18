import { notFound } from "next/navigation";
import { regionKey } from "@/lib/contracts";
import { uuid } from "@/features/payments/model";
import { PaymentReturnLink } from "@/features/payments/return-link";

export const metadata = { referrer: "no-referrer" as const, robots: { index: false, follow: false } };

export default async function PaymentReturnPage({ params, searchParams }: {
  params: Promise<{ region: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const region = regionKey.safeParse((await params).region).data;
  const query = await searchParams;
  const orderId = uuid.safeParse(query.orderId).data;
  if (!region || !orderId || Object.keys(query).length !== 1) notFound();
  // Establish a document on the same site before navigating to the Strict-cookie protected page.
  const href = "/" + region + "/pay?" + new URLSearchParams({ orderId });
  return <PaymentReturnLink href={href} />;
}
