import type { testAssets } from "../../crypto/addresses";

export type TestChain = keyof typeof testAssets;
export type ChainQuote = Readonly<{
  chain: TestChain;
  address: string;
  asset: "USDC" | "BTC";
  contract: string | null;
  amountAtomic: bigint;
  validFrom: number;
  expiresAt: number;
  confirmations: number;
}>;
export type ChainTransaction = Readonly<{
  chain: TestChain;
  address: string;
  asset: "USDC" | "BTC";
  contract: string | null;
  amountAtomic: bigint;
  blockTime: number;
  confirmations: number;
}>;
export interface ChainVerifier {
  verify(hash: string, quote: ChainQuote): Promise<{ accepted: boolean; reason: string }>;
}
