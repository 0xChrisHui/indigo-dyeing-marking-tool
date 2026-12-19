// Storefront copy falls back to English (or Chinese) on pages whose own locale reads right to left.
// Spread the result onto any container that holds such copy: `lang` names the copy language and
// `dir` is set only when the copy runs the other way from the page, so English punctuation stays put.
const rightToLeftLocales: readonly string[] = ["ar"];

export function copyAttributes(pageLocale: string, copyLanguage: string) {
  const pageRtl = rightToLeftLocales.includes(pageLocale);
  const copyRtl = rightToLeftLocales.includes(copyLanguage);
  return { lang: copyLanguage, dir: pageRtl === copyRtl ? undefined : copyRtl ? ("rtl" as const) : ("ltr" as const) };
}
