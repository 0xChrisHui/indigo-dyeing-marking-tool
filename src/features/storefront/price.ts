// One price format for every storefront surface; callers choose the locale they already render in.
export function formatPrice(locale: string, currency: string, cents: number) {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(cents / 100);
}
