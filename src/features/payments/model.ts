import { z } from "zod";
import type { Order } from "@/lib/contracts";

export const chains = z.enum(["sepolia", "bitcoin-testnet3"]);
export const uuid = z.uuid();
export const paymentMethod = z.enum(["wallet", "exchange"]);
export const atomic = z.string().regex(/^\d{1,28}$/);
export const currency = z.enum(["USD", "CNY"]);
export const attemptRow = z.object({
  order_id: uuid, reservation_id: uuid, method: z.enum(["stripe", "crypto"]), provider_id: z.string().nullable(),
  checkout_url: z.string().nullable(), amount: z.int().positive(), currency,
  status: z.enum(["creating", "pending", "expired", "succeeded", "needs_review"]),
  exception_code: z.string().nullable(), created_at: z.date(),
  stripe_idempotency_key: z.string().nullable().optional(),
  stripe_return_origin: z.string().nullable().optional(),
  paid_unconfirmed_since: z.date().nullable().optional(),
});
export type AttemptRow = z.infer<typeof attemptRow>;
export const quoteRow = z.object({
  id: uuid, order_id: uuid, chain: chains, asset: z.enum(["USDC", "BTC"]),
  receiving_address: z.string(), refund_address: z.string().nullable(), refund_method: paymentMethod,
  amount_atomic: atomic, tail_atomic: atomic, valid_from: z.date(), expires_at: z.date(),
});
export type QuoteRow = z.infer<typeof quoteRow>;
export const refundRow = z.object({
  id: uuid, amount_atomic: atomic, address: z.string(),
  status: z.enum(["pending_approval", "awaiting_signature", "refunded"]),
  tx_hash: z.string().nullable(), chain: chains, asset: z.enum(["USDC", "BTC"]), receiving_address: z.string(),
  acceptance_run: z.string().nullable(),
});

export function orderPrice(order: Pick<Order, "shipping" | "totals">) {
  return order.shipping.region === "cn"
    ? { amount: order.totals.baseCNY ?? 0, currency: "CNY" as const }
    : { amount: order.totals.baseUSD, currency: "USD" as const };
}

export function presentQuote(quote: QuoteRow, now: Date) {
  return {
    id: quote.id, chain: quote.chain, asset: quote.asset, address: quote.receiving_address,
    amountAtomic: quote.amount_atomic, tailAtomic: quote.tail_atomic, expiresAt: quote.expires_at.toISOString(),
    remainingSeconds: Math.max(0, Math.ceil((quote.expires_at.getTime() - now.getTime()) / 1_000)),
  };
}
export type QuoteView = ReturnType<typeof presentQuote>;

export function formatAtomic(atomicValue: string, asset: "USDC" | "BTC") {
  const decimals = asset === "USDC" ? 6 : 8;
  const value = atomicValue.padStart(decimals + 1, "0");
  return value.slice(0, -decimals) + "." + value.slice(-decimals);
}
