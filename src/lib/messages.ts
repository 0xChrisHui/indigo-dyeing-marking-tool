import type { Locale } from "./contracts";

const namespaces = {
  "foundation": (language: Locale) => import("@/features/foundation/messages/" + language + ".json"),
  "storefront": (language: Locale) => import("@/features/storefront/messages/" + language + ".json"),
  "customize": (language: Locale) => import("@/features/customize/messages/" + language + ".json"),
  "content-library": (language: Locale) => import("@/features/content-library/messages/" + language + ".json"),
  "checkout": (language: Locale) => import("@/features/checkout/messages/" + language + ".json"),
  "ig-drafts": (language: Locale) => import("@/features/ig-drafts/messages/" + language + ".json"),
  "payments": (language: Locale) => import("@/features/payments/messages/" + language + ".json"),
  "admin": (language: Locale) => import("@/features/admin/messages/" + language + ".json"),
  "seo-geo": (language: Locale) => import("@/features/seo-geo/messages/" + language + ".json"),
  "visual-fx": (language: Locale) => import("@/features/visual-fx/messages/" + language + ".json"),
  "rice-points": (language: Locale) => import("@/features/rice-points/messages/" + language + ".json"),
  "template-final": (language: Locale) => import("@/features/template-final/messages/" + language + ".json"),
};

export async function loadMessages(language: Locale) {
  const pairs = await Promise.all(Object.entries(namespaces).map(async ([id, load]) => {
    const english = await load("en");
    const localized = language === "en" ? english : await load(language);
    return [id, { ...english.default, ...localized.default }] as const;
  }));
  return Object.fromEntries(pairs);
}
