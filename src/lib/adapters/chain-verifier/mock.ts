import type { ChainTransaction, ChainVerifier } from "./index";

export function mockChainVerifier(transactions: Readonly<Record<string, ChainTransaction>> = {}): ChainVerifier {
  return {
    async verify(hash, quote) {
      const tx = Object.hasOwn(transactions, hash) ? transactions[hash] : undefined;
      if (!tx) return { accepted: false, reason: "unknown_transaction" };
      if (tx.chain !== quote.chain || tx.address !== quote.address || tx.asset !== quote.asset || tx.contract !== quote.contract) {
        return { accepted: false, reason: "asset_or_destination_mismatch" };
      }
      if (tx.blockTime < quote.validFrom || tx.blockTime > quote.expiresAt) return { accepted: false, reason: "outside_window" };
      if (tx.confirmations < quote.confirmations) return { accepted: false, reason: "unconfirmed" };
      if (tx.amountAtomic < quote.amountAtomic) return { accepted: false, reason: "insufficient_amount" };
      return { accepted: true, reason: "verified" };
    },
  };
}
