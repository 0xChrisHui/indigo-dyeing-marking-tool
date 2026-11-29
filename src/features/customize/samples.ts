import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sampleDesign, type RegionKey } from "@/lib/contracts";
import { readApprovedSamples } from "@/features/content-library/read";

export async function approvedSamples(region: RegionKey) {
  return (await readApprovedSamples(region)).map((sample) => sampleDesign.parse(sample))
    .filter((sample) => sample.status === "approved" && sample.regionKeys.includes(region));
}

export async function sampleImage(region: RegionKey, id: string) {
  const sample = (await approvedSamples(region)).find((item) => item.sampleId === id);
  if (!sample) return null;
  if (sample.imageRoute === "/fixtures/content-library/rings-sample.jpg") {
    return readFile(join(process.cwd(), "public", "fixtures", "content-library", "rings-sample.jpg"));
  }
  const deployment = process.env.VERCEL_URL;
  const local = !process.env.VERCEL_ENV && process.env.PORT;
  if (!deployment && !local) return null;
  // The sample reader's approved route belongs to this app. Never follow redirects or fetch other origins.
  if (!/^\/api\/library\/samples\/[a-z0-9_-]+\/image$/i.test(sample.imageRoute)) return null;
  const base = deployment ? "https://" + deployment : "http://127.0.0.1:" + local;
  const response = await fetch(new URL(sample.imageRoute, base), { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok || !/^image\/(jpeg|png|webp)$/.test(response.headers.get("content-type") ?? "")) return null;
  return Buffer.from(await response.arrayBuffer());
}
