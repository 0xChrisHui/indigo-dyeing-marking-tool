import type { ReactNode } from "react";

// Public entry point for rice-points.

// Placeholder until the rice-points module is delivered. The payment page (owned by payments) renders this for every
// visit to /:region/pay, with or without an order, and hands the result to PaymentMethodsSlot as its extension. The module
// replaces it with the "buy with Rice" option, which must return nothing outside /cn. Keep the props.
export function RiceMethod(props: { region: string; orderId?: string }): ReactNode {
  void props;
  return null;
}
