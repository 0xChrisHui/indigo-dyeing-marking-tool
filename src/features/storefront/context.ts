import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { regionKey } from "@/lib/contracts";
import { getRegionContext, languageCookie, regionCookie } from "@/lib/routing";

export async function storefrontContext(region: string) {
  const key = regionKey.safeParse(region);
  if (!key.success) notFound();
  const preferences = await cookies();
  const language = preferences.get(regionCookie)?.value === key.data ? preferences.get(languageCookie)?.value : undefined;
  return getRegionContext(key.data, language);
}
