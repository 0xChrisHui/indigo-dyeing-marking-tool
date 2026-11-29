import { expect, type APIRequestContext } from "@playwright/test";
import { cookieHeader } from "./cookies";
import { routingCases, routingHeaders } from "./region-cases";

export async function checkEntryRouting(request: APIRequestContext) {
  const relayValue = process.env.EDGE_PROXY_SECRET;
  for (const input of routingCases) {
    const headers = routingHeaders(input, relayValue);
    if (headers.cookie) headers.cookie = await cookieHeader(request, headers.cookie);
    const result = await request.get("/", { headers, maxRedirects: 0 });
    expect(result.status(), input.name).toBe(307);
    expect(result.headers()["cache-control"], input.name).toContain("no-store");
    // Hosted Vercel can replace the supplied country header. The complete matrix also runs in Vitest.
    if (!process.env.CI || "bot" in input || "choice" in input) {
      if (input.name === "relay before country" && !relayValue) continue;
      expect(new URL(result.headers().location ?? "", result.url()).pathname, input.name).toBe("/" + input.region);
    }
  }
}
