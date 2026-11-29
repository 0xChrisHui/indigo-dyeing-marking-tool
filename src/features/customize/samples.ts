import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { headers } from "next/headers";
import { GET as readLibraryMedia } from "@/app/api/library/samples/[id]/image/route";
import { readApprovedSamples } from "@/features/content-library/read";
import { sampleDesign, type RegionKey } from "@/lib/contracts";

const bundledSampleRoute = "/fixtures/content-library/rings-sample.jpg";

export function readBundledSample() {
  return readFile(join(process.cwd(), "public", "fixtures", "content-library", "rings-sample.jpg"));
}

export async function approvedSamples(region: RegionKey) {
  return (await readApprovedSamples(region)).map((sample) => sampleDesign.parse(sample))
    .filter((sample) => sample.status === "approved" && sample.regionKeys.includes(region));
}

export async function sampleImage(region: RegionKey, id: string) {
  const sample = (await approvedSamples(region)).find((item) => item.sampleId === id);
  if (!sample) return null;
  if (sample.imageRoute === bundledSampleRoute) return readBundledSample();

  const mediaId = /^\/api\/library\/samples\/([a-z0-9_-]+)\/image$/i.exec(sample.imageRoute)?.[1];
  if (mediaId !== sample.sampleId) return null;
  // Use the public media handler in-process so its approval and fixture-scope checks still apply.
  const request = new Request("http://localhost" + sample.imageRoute, { headers: await headers() });
  const response = await readLibraryMedia(request, { params: Promise.resolve({ id: mediaId }) });
  if (!response.ok || !/^image\/(jpeg|png|webp)$/.test(response.headers.get("content-type") ?? "")) return null;
  return Buffer.from(await response.arrayBuffer());
}
