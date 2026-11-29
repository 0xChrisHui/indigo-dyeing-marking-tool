import { z } from "zod";
import { notFound } from "next/navigation";
import { testTarget } from "@/lib/access";
import { readApprovedCopy } from "@/features/content-library/read";
import { UploadSample } from "@/features/foundation/upload-sample";
import { PaymentMethodsSlot } from "@/features/foundation/slots";

export default async function FoundationSamples({ searchParams }: { searchParams: Promise<{ upload?: string }> }) {
  if (!testTarget()) notFound();
  const id = z.uuid().safeParse((await searchParams).upload);
  const [caption] = await readApprovedCopy("global", "en");
  return <><h1>Foundation rehearsal</h1><p>{caption?.text}</p><UploadSample initialId={id.data ?? null} /><PaymentMethodsSlot /></>;
}
