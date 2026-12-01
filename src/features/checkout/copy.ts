import "server-only";
import { cookies } from "next/headers";
import { createTranslator } from "next-intl";
import type { RegionKey } from "@/lib/contracts";
import { getRegionContext, languageCookie, regionCookie } from "@/lib/routing";
import english from "./messages/en.json";
import simplified from "./messages/zh.json";
import traditional from "./messages/zh-Hant.json";

export async function checkoutCopy(region: RegionKey) {
  const preferences = await cookies();
  const language = preferences.get(regionCookie)?.value === region ? preferences.get(languageCookie)?.value : undefined;
  const { locale } = getRegionContext(region, language);
  const messages = locale === "zh" ? simplified : locale === "zh-Hant" ? traditional : english;
  return { locale, t: createTranslator({ locale, messages }) };
}
