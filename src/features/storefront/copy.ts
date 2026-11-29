import { createTranslator } from "next-intl";
import type { Locale } from "@/lib/contracts";
import english from "./messages/en.json";
import simplified from "./messages/zh.json";
import traditional from "./messages/zh-Hant.json";

export function storefrontCopy(locale: Locale) {
  const language = locale === "zh" || locale === "zh-Hant" ? locale : "en";
  const messages = language === "zh" ? simplified : language === "zh-Hant" ? traditional : english;
  return { language, t: createTranslator({ locale: language, messages }) };
}
