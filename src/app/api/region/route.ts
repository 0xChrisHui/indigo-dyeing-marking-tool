import { NextResponse } from "next/server";
import { regionKey } from "@/lib/contracts";
import { getRegionContext, languageCookie, regionCookie } from "@/lib/routing";

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403 });
  const values = await request.formData().catch(() => null);
  const region = regionKey.safeParse(values?.get("region"));
  if (!region.success) return new Response(null, { status: 400 });
  const preferred = values?.get("language");
  const context = getRegionContext(region.data, typeof preferred === "string" ? preferred : undefined);
  const response = new NextResponse(null, { status: 303, headers: { Location: "/" + context.regionKey } });
  const options = { path: "/", sameSite: "lax", httpOnly: true, secure: process.env.VERCEL_ENV === "preview", maxAge: 31_536_000 } as const;
  response.cookies.set(regionCookie, context.regionKey, options);
  response.cookies.set(languageCookie, context.locale, options);
  return response;
}
