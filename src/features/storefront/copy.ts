import { createTranslator } from "next-intl";
import type { Locale } from "@/lib/contracts";
import arabic from "./messages/ar.json";
import english from "./messages/en.json";
import spanish from "./messages/es.json";
import simplified from "./messages/zh.json";
import traditional from "./messages/zh-Hant.json";

export function storefrontCopy(locale: Locale) {
  const language: "en" | "zh" | "zh-Hant" = locale === "zh" || locale === "zh-Hant" ? locale : "en";
  const messages = language === "zh" ? simplified : language === "zh-Hant" ? traditional : english;
  return { language, t: createTranslator({ locale: language, messages }) };
}

const galleryMessages = { ar: arabic, en: english, es: spanish, zh: simplified, "zh-Hant": traditional };

export function galleryCopy(locale: Locale) {
  return createTranslator({ locale, messages: galleryMessages[locale] });
}
