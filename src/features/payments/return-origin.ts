import type { RegionKey } from "@/lib/contracts";
import { trustedRelay } from "@/lib/routing";

function httpsOrigin(value: string | null | undefined) {
  const url = URL.parse(value?.trim() ?? "");
  return url?.protocol === "https:" && url.href === url.origin + "/" ? url.origin : null;
}

function vercelOrigin(host: string | undefined) {
  return host && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.vercel\.app$/.test(host) ? "https://" + host : null;
}

export function stripeReturnOrigin(request: Request, env: Readonly<Record<string, string | undefined>> = process.env) {
  if (env.TARGET_KIND !== "manual-test" || env.VERCEL_ENV !== "preview") return null;
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site" || site === "same-site") return null;

  const configured = (env.STRIPE_CHECKOUT_ORIGINS ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  const origins = configured.map(httpsOrigin);
  if (origins.some((origin) => origin === null)) return null;
  const branch = vercelOrigin(env.VERCEL_BRANCH_URL);
  const allowed = new Set([...origins, branch, vercelOrigin(env.VERCEL_URL)].filter(Boolean));

  const host = request.headers.get("host") ?? new URL(request.url).host;
  const requestOrigin = httpsOrigin("https://" + host);
  const rawOrigin = request.headers.get("origin");
  const browserOrigin = rawOrigin === null ? requestOrigin : httpsOrigin(rawOrigin);
  if (!browserOrigin || !allowed.has(browserOrigin) || (rawOrigin !== null && rawOrigin !== browserOrigin)) return null;

  if (trustedRelay(request.headers, env.EDGE_PROXY_SECRET)) {
    return rawOrigin !== null && site === "same-origin" && requestOrigin === branch ? browserOrigin : null;
  }
  return browserOrigin === requestOrigin ? browserOrigin : null;
}

export function stripeReturnUrl(region: RegionKey, orderId: string, reservedOrigin: string | null | undefined,
  env: Readonly<Record<string, string | undefined>> = process.env) {
  // Legacy reservations replay exactly the URL parameters used before the origin was stored.
  const origin = reservedOrigin == null ? vercelOrigin(env.VERCEL_URL) : httpsOrigin(reservedOrigin);
  if (!origin) throw new Error("Stripe Checkout requires an approved return origin.");
  const path = "/" + region + (reservedOrigin == null ? "/pay" : "/pay/return");
  const url = new URL(path, origin);
  url.searchParams.set("orderId", orderId);
  return url;
}
