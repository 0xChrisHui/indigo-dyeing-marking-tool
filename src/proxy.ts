import { NextResponse, type NextRequest } from "next/server";
import { pathRegion, regionCookie, resolveRegion } from "./lib/routing";

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/") {
    const region = resolveRegion(request.cookies.get(regionCookie)?.value, request.headers, process.env.EDGE_PROXY_SECRET);
    const url = request.nextUrl.clone();
    url.pathname = "/" + region;
    const result = NextResponse.redirect(url);
    result.headers.set("Cache-Control", "private, no-store");
    return result;
  }
  const headers = new Headers(request.headers);
  headers.set("x-indigo-region", pathRegion(request.nextUrl.pathname));
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/", "/eu/:path*", "/us/:path*", "/latam/:path*", "/me/:path*", "/cn/:path*", "/global/:path*"] };
