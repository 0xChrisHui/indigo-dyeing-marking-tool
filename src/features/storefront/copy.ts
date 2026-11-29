import type { Locale } from "@/lib/contracts";
import en from "./messages/en.json";

const loaders = {
  en: async () => en,
  es: async () => (await import("./messages/es.json")).default,
  ar: async () => (await import("./messages/ar.json")).default,
  zh: async () => (await import("./messages/zh.json")).default,
  "zh-Hant": async () => (await import("./messages/zh-Hant.json")).default,
} satisfies Record<Locale, () => Promise<typeof en>>;

export function storefrontCopy(locale: Locale) {
  return loaders[locale]();
}
