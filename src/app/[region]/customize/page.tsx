import { notFound } from "next/navigation";
import { regionKey } from "@/lib/contracts";
import { Customize } from "@/features/customize/customizer";
import { approvedSamples } from "@/features/customize/samples";

export default async function CustomizePage({ params }: { params: Promise<{ region: string }> }) {
  const parsed = regionKey.safeParse((await params).region);
  if (!parsed.success) notFound();
  return <Customize region={parsed.data} samples={await approvedSamples(parsed.data)} />;
}
