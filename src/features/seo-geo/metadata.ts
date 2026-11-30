import type { RegionKey } from "@/lib/contracts";

const languages = {
  eu: "en-GB",
  us: "en-US",
  latam: "es",
  me: "ar",
  cn: "zh-Hans",
  global: "en",
} satisfies Record<RegionKey, string>;

export function siteOrigin() {
  const configured = process.env.SEO_SITE_URL?.trim();
  const site = configured && /^https?:\/\/[^/\\?#@\s]+\/?$/i.test(configured) ? URL.parse(configured) : null;
  if (site) return site.origin;

  const deploymentHost = process.env.VERCEL_URL;
  return deploymentHost
    ? new URL(`https://${deploymentHost}`).origin
    : `http://localhost:${process.env.PORT ?? "3000"}`;
}

// Spanish and Arabic information pages use English until their back translations are approved.
export const indexedInfoRegions: readonly RegionKey[] = ["eu", "us", "cn", "global"];

export function regionalAlternates(origin: string, suffix: string, regions: readonly RegionKey[]) {
  return Object.fromEntries([
    ...regions.map((region) => [languages[region], origin + "/" + region + suffix]),
    ["x-default", origin + "/global" + suffix],
  ]);
}
