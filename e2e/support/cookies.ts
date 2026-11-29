import type { APIRequestContext } from "@playwright/test";

// A raw Cookie header replaces the request context's cookie jar, which would drop the platform bypass
// cookie. Send the jar's cookies together with the explicit ones; explicit names win.
export async function cookieHeader(request: APIRequestContext, explicit: string): Promise<string> {
  const names = new Set(explicit.split(";").map((part) => part.split("=")[0]?.trim()));
  const jar = (await request.storageState()).cookies
    .filter((cookie) => !names.has(cookie.name))
    .map((cookie) => cookie.name + "=" + cookie.value);
  return [...jar, explicit].join("; ");
}
