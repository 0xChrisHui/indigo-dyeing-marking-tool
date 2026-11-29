import { locale, type Locale, type RegionContext, type RegionKey } from "./contracts";

const defaults = {
  eu: { locale: "en", displayCurrency: "EUR", fx: 1 },
  us: { locale: "en", displayCurrency: "USD", fx: 1 },
  latam: { locale: "es", displayCurrency: "USD", fx: 1 },
  me: { locale: "ar", displayCurrency: "USD", fx: 1 },
  cn: { locale: "zh", displayCurrency: "CNY", fx: 6.7 },
  global: { locale: "en", displayCurrency: "USD", fx: 1 },
} as const;

export function getRegionContext(region: RegionKey, preference?: string): RegionContext {
  const language = locale.safeParse(preference);
  const canUse = language.success && languagesForRegion(region).includes(language.data);
  const selected = canUse ? language.data : defaults[region].locale;
  return { ...defaults[region], regionKey: region, locale: selected, dir: selected === "ar" ? "rtl" : "ltr" };
}

export function languagesForRegion(region: RegionKey): readonly Locale[] {
  if (region === "cn") return ["zh", "zh-Hant"];
  const preferred = defaults[region].locale;
  return preferred === "en" ? ["en"] : [preferred, "en"];
}
