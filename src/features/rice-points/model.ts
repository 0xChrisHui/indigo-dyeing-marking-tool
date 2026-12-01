import { z } from "zod";

export const moduleId = "rice-points";
export const reconcileType = "rice.reconcile";
export const minute = 60_000;
export const system = { kind: "system" } as const;
export const providerId = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const checkoutToken = z.string().max(128).regex(/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/);
export const identifier = z.string().min(1).max(128).refine((value) => value.trim() === value && value.length > 0);
export const positiveInteger = z.int().positive();
export const amountString = z.string().regex(/^[1-9][0-9]{0,15}$/).refine((value) => positiveInteger.safeParse(Number(value)).success);
export const providerStatus = z.enum(["pending", "succeeded", "expired", "canceled"]);
export const refundStatus = z.enum(["duplicate_payment", "payment_after_cancellation"]);
export const providerIntent = z.object({
  id: providerId,
  external_order_id: z.string().min(1).max(255),
  point_id: identifier,
  amount: amountString,
  payee_account_id: identifier.nullish(),
  status: providerStatus,
  transaction_id: identifier.nullish(),
  checkout_url: z.string().max(2048).optional(),
});
export type ProviderIntent = z.infer<typeof providerIntent>;

export const faults = z.enum([
  "succeeded", "wrong-amount", "wrong-asset", "wrong-payee", "wrong-external-order", "wrong-intent-id",
  "pending", "missing-transaction", "wrong-origin", "wrong-path", "wrong-create-payee", "conflicting-amount-for-key",
  "create-response-lost", "lookup-unavailable",
]);
export const fixtureConfig = z.object({ clock: z.iso.datetime(), origin: z.url(), fault: faults.optional() });
const mockPosts = z.partialRecord(z.enum(["201", "409", "502"]), amountString);
export const intentRow = z.object({
  id: z.uuid(), order_id: z.uuid(), attempt: z.int().positive(), provider_id: providerId.nullable(),
  external_order_id: z.string(), amount: amountString.nullable(), asset_id: identifier.nullable(),
  payee_id: identifier.nullable(), mode: z.enum(["mock", "sandbox"]).nullable(),
  status: providerStatus.or(z.literal("creating")), created_at: z.date(), expires_at: z.date().nullable(),
  checkout_url: z.string().nullable(), transaction_id: identifier.nullable(), last_checked_at: z.date().nullable(),
  provider_terminal_confirmed: z.boolean(), refund_status: refundStatus.nullable(),
  refund_transaction_id: identifier.nullable(), refund_received_at: z.date().nullable(), refund_signal_recorded: z.boolean(),
  fixture: fixtureConfig.nullable(), mock_posts: mockPosts,
});
export type IntentRow = z.infer<typeof intentRow>;

// The real DEMO service does not report the payee wallet on create or lookup (field-notes, 2026-11-30), so a
// sandbox record that omits it is accepted; a record that names a different payee is still rejected. Mock stays strict.
export function matchesIntent(intent: ProviderIntent, row: Pick<IntentRow, "provider_id" | "external_order_id" | "asset_id" | "amount" | "payee_id" | "mode">) {
  const payeeMatches = row.payee_id === null || intent.payee_account_id === row.payee_id ||
    (row.mode === "sandbox" && intent.payee_account_id == null);
  return (row.provider_id === null || intent.id === row.provider_id) &&
    intent.external_order_id === row.external_order_id && intent.point_id === row.asset_id &&
    intent.amount === row.amount && payeeMatches;
}

export function confirmedTransaction(intent: ProviderIntent) {
  return intent.status === "succeeded" ? identifier.safeParse(intent.transaction_id).data : undefined;
}

export function checkoutUrl(value: string | undefined, origin: string, path: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.origin === origin && !url.username && !url.password && url.pathname.startsWith(path) &&
      checkoutToken.safeParse(url.pathname.slice(path.length)).success ? url.href : null;
  } catch {
    return null;
  }
}

export function calculatedPoints(cnyTotal: number, ricePerCny: number) {
  const points = Math.round(cnyTotal * ricePerCny / 100);
  return z.int().nonnegative().parse(points);
}
