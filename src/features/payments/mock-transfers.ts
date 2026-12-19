import "server-only";
import type { PoolClient } from "pg";
import type { z } from "zod";
import { testAssets } from "@/lib/crypto/addresses";
import type { QuoteRow } from "./model";
import { fixture, fixtureTransfer, minute, type fixtureSamples } from "./store";

function mockTransfer(quote: QuoteRow, sample: z.infer<typeof fixtureSamples>): z.infer<typeof fixtureTransfer> {
  const spec = testAssets[quote.chain];
  const otherChain = quote.chain === "sepolia" ? "bitcoin-testnet3" : "sepolia";
  const sender = quote.chain === "sepolia" ? "0x" + "1".padStart(40, "0") : null;
  const delta = sample === "short" ? -1n :
    (sample === "excess" || sample === "unproven-overpay") ? 1n : sample === "unmatched" ? 1_000_000_000n : 0n;
  return fixtureTransfer.parse({
    quoteId: sample === "unmatched" || sample === "unproven-overpay" ? null : quote.id,
    chain: sample === "wrong-chain" ? otherChain : quote.chain,
    asset: sample === "wrong-asset" ? testAssets[otherChain].asset : quote.asset,
    contract: sample === "wrong-contract" ? "invalid-contract" : spec.contract,
    address: sample === "wrong-recipient" ? "invalid-recipient" : quote.receiving_address,
    sender, confirmations: sample === "low-confirmations" ? 0 : spec.confirmations,
    blockTime: sample === "late" ? quote.expires_at.getTime() + minute : quote.valid_from.getTime(),
    amountAtomic: (BigInt(quote.amount_atomic) + delta).toString(),
  });
}

export async function freezeMockTransfers(db: PoolClient, run: string, quote: QuoteRow) {
  const { rows } = await db.query<{ id: string }>(
    "select id from orders where acceptance_run = $1 order by created_at, id limit 1", [run]);
  if (rows[0]?.id !== quote.order_id) return;
  const config = await fixture(db, run, true);
  if (!config || config.transfers || !Object.keys(config.txs).length) return;
  const transfers = Object.fromEntries(Object.entries(config.txs).map(([hash, sample]) => [hash, mockTransfer(quote, sample)]));
  await db.query("update payment_events set fixture = $2 where provider_event_id = $1", ["fixture:" + run, { ...config, transfers }]);
}
