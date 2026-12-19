import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { regionKey } from "@/lib/contracts";
import { getRegionContext, languageCookie, regionCookie } from "@/lib/routing";
import { storefrontCopy } from "./copy";
import { copyAttributes } from "./language";

export async function storefrontRegion(region: string) {
  const key = regionKey.safeParse(region);
  if (!key.success) notFound();
  const preferences = await cookies();
  const language = preferences.get(regionCookie)?.value === key.data ? preferences.get(languageCookie)?.value : undefined;
  const context = getRegionContext(key.data, language);
  const copy = storefrontCopy(context.locale);
  // `attrs` goes on every container that holds storefront copy (lang plus a direction when it differs from the page).
  return { context, ...copy, attrs: copyAttributes(context.locale, copy.language) };
}
