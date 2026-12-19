import type { ChainQuote, ChainTransaction } from "@/lib/adapters/chain-verifier";

export function matchesQuotedTransfer(
  quote: Pick<ChainQuote, "amountAtomic" | "validFrom" | "expiresAt">,
  transfer: Pick<ChainTransaction, "amountAtomic" | "blockTime">,
) {
  return transfer.amountAtomic === quote.amountAtomic &&
    transfer.blockTime >= quote.validFrom && transfer.blockTime <= quote.expiresAt;
}
