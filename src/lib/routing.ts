import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { regionKey, type RegionKey } from "./contracts";
import manifest from "../../env.manifest.json";
export { getRegionContext } from "./regions";

export const regionCookie = "indigo_region";
export const languageCookie = "indigo_language";

const groups: Record<Exclude<RegionKey, "global">, string> = {
  eu: "AT BE BG HR CY CZ DE DK EE ES FI FR GB GR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK CH",
  us: "US CA",
  latam: "AR BO BR CL CO CR CU DO EC GT HN MX NI PA PE PR PY SV UY VE",
  me: "AE BH EG IQ JO KW LB OM PS QA SA SY YE",
  cn: "CN HK",
};

export const countryRegions = new Map(Object.entries(groups).flatMap(([key, codes]) =>
  codes.split(" ").map((code) => [code, regionKey.parse(key)] as const)));

export function trustedRelay(headers: Headers, secret: string | undefined): boolean {
  const header = headers.get(manifest.edgeHeaders.secret);
  if (!secret || !header) return false;
  const actual = Buffer.from(header);
  const expected = Buffer.from(secret);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function resolveRegion(choice: string | undefined, headers: Headers, secret: string | undefined): RegionKey {
  const manual = regionKey.safeParse(choice);
  if (manual.success) return manual.data;
  if (/bot\b|crawler|spider|slurp/i.test(headers.get("user-agent") ?? "")) return "global";
  if (trustedRelay(headers, secret)) return "cn";
  return countryRegions.get(headers.get("x-vercel-ip-country")?.toUpperCase() ?? "") ?? "global";
}

export function clientIp(headers: Headers, env = process.env): string {
  if (trustedRelay(headers, env.EDGE_PROXY_SECRET)) {
    const value = headers.get(manifest.edgeHeaders.clientIp);
    if (value && isIP(value)) return value;
  }
  const value = env.VERCEL_ENV ? headers.get("x-vercel-forwarded-for") : null;
  return value && isIP(value) ? value : "unknown";
}

export function pathRegion(pathname: string): RegionKey {
  const key = regionKey.safeParse(pathname.split("/")[1]);
  return key.success ? key.data : "global";
}
