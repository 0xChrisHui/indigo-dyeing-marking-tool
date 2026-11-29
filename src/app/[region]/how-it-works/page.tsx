import Link from "next/link";
import { regionKey } from "@/lib/contracts";
import { readApprovedSamples } from "@/features/content-library/read";
import { productMetadata } from "@/features/storefront/metadata";
import { ProductViewerSlot } from "@/features/foundation/slots";

export default async function HowItWorks({ params }: { params: Promise<{ region: string }> }) {
  const key = regionKey.parse((await params).region);
  const samples = await readApprovedSamples(key);
  const product = await productMetadata("sample-scarf", key);
  return (
    <>
      <h1>{product?.title}</h1>
      <p>{product?.description}</p>
      <ul>{samples.map((sample) => <li key={sample.sampleId}><Link href={sample.imageRoute}>{sample.title}</Link></li>)}</ul>
      <ProductViewerSlot />
    </>
  );
}
