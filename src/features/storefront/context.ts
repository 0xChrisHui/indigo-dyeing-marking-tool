import { createTranslator } from "next-intl";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { regionKey, type Locale } from "@/lib/contracts";
import { getRegionContext, languageCookie, regionCookie } from "@/lib/routing";

export async function storefrontContext(region: string) {
  const key = regionKey.safeParse(region);
  if (!key.success) notFound();
  const preferences = await cookies();
  const language = preferences.get(regionCookie)?.value === key.data ? preferences.get(languageCookie)?.value : undefined;
  return getRegionContext(key.data, language);
}

export async function storefrontTranslations(locale: Locale) {
  const localized: { default: Record<string, string> } = await import("./messages/" + locale + ".json");
  return createTranslator({ locale, messages: localized.default });
}
