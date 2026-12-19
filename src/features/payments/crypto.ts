import "server-only";
import { z } from "zod";
import { resolveAdapter } from "@/lib/adapters/resolver";
import { mockChainVerifier } from "@/lib/adapters/chain-verifier/mock";
import { testAssets } from "@/lib/crypto/addresses";
import type { Order } from "@/lib/contracts";
import { missing, privateJson } from "@/features/customize/http";
import { normalizeAddress, validAddress } from "./address";
import { placeholderAddress, readTransfer, rpcConfigured, type Transfer } from "./adapters/chain";
import { refreshStaleStripe } from "./card";
import { attemptRow, chains, orderPrice, paymentMethod, presentQuote, quoteRow, uuid, type QuoteRow } from "./model";
import { freezeMockTransfers } from "./mock-transfers";
import { quoteAmounts, rateMicros } from "./quote-rate";
import { archiveExpiredStripe, expiredStripe, fixture, lockOrder, minute, settle, system, withDatabase } from "./store";
import { matchesQuotedTransfer } from "./transfer-match";

export const quoteInput = z.object({
  orderId: uuid, chain: z.string().max(64), asset: z.string().max(16), method: paymentMethod,
  useSender: z.boolean().optional(), refundAddress: z.string().max(90).optional(), confirmRefundAddress: z.string().max(90).optional(),
});
export const submissionInput = z.object({ quoteId: uuid, hash: z.string().max(66) });
export const problem = (code: string, status = 422) => privateJson({ code }, status);

export function transactionHash(chain: QuoteRow["chain"], value: string) {
  const hash = value.trim().toLowerCase();
  return (chain === "sepolia" ? /^0x[a-f0-9]{64}$/ : /^[a-f0-9]{64}$/).test(hash) ? hash : null;
}

function refundDestination(input: z.infer<typeof quoteInput>, chain: QuoteRow["chain"]) {
  if (input.method === "wallet" && chain === "sepolia" && input.useSender) return null;
  const { refundAddress, confirmRefundAddress } = input;
  if (!refundAddress || !confirmRefundAddress) return problem("refund_address_required");
  if (!validAddress(chain, refundAddress) || !validAddress(chain, confirmRefundAddress)) return problem("refund_address_invalid");
  const address = normalizeAddress(chain, refundAddress);
  if (address !== normalizeAddress(chain, confirmRefundAddress)) return problem("refund_address_mismatch");
  return address;
}

export async function createQuote(order: Order, input: z.infer<typeof quoteInput>) {
  const chain = chains.safeParse(input.chain).data;
  if (!chain || input.asset !== testAssets[chain].asset) return problem("unsupported_network");
  const refund = refundDestination(input, chain);
  if (refund instanceof Response) return refund;
  const { mode } = await resolveAdapter("chain-verifier");
  if (process.env.TARGET_KIND !== "test" && (mode !== "sandbox" || !rpcConfigured(chain) || placeholderAddress(chain))) {
    return problem("payment_unavailable", 503);
  }
  await refreshStaleStripe(order.orderId);

  return withDatabase(system, async (db) => {
    const row = await lockOrder(db, order.orderId);
    if (row?.status !== "pending_payment") return problem("order_not_payable", 409);
    if ((await db.query("select 1 from payments where order_id = $1 and not (method = 'stripe' and status = 'expired')",
      [order.orderId])).rowCount) return problem("payment_already_started", 409);
    const config = await fixture(db, row.acceptance_run);
    if (placeholderAddress(chain) && !config) return problem("payment_unavailable", 503);
    const now = config ? new Date(config.clock) : new Date();
    const previous = await db.query("select * from crypto_quotes where order_id = $1 and expires_at >= $2 limit 1", [row.id, now]);
    if (previous.rows[0]) {
      const existing = quoteRow.parse(previous.rows[0]);
      if (existing.chain !== chain || existing.refund_address !== refund || existing.refund_method !== input.method) {
        return problem("quote_already_active", 409);
      }
      if (config && row.acceptance_run) await freezeMockTransfers(db, row.acceptance_run, existing);
      return privateJson(presentQuote(existing, now), 201);
    }
    const { asset, address } = testAssets[chain];
    const units = asset === "USDC" ? 1_000_000n : 100_000_000n;
    // BTC is quoted only with a configured test rate or an explicitly synthetic reference rate.
    const btcRate = !config && asset === "BTC" ?
      await db.query("select value from settings where setting_key = 'crypto_btc_usd_cents'") : null;
    const btcCents = config ? 10_000_000 : z.int().positive().safeParse(btcRate?.rows[0]?.value).data;
    const micros = asset === "USDC" ? BigInt(config?.usdcUsdRateMicros ?? rateMicros(config?.usdcUsdRate ?? 1)) :
      BigInt(btcCents ?? 0) * 10_000n;
    if (!micros || order.totals.baseUSD <= 0) return problem("payment_unavailable", 503);
    const { base, maxTail } = quoteAmounts(order.totals.baseUSD, units, micros);
    if (!maxTail) return problem("payment_unavailable", 503);
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["payments:quote:" + chain]);
    const used = await db.query<{ tail: string }>(`
      select (amount_atomic - $4::numeric)::text as tail
      from crypto_quotes where chain = $1 and receiving_address = $2 and reserved_until >= $3
        and amount_atomic > $4::numeric and amount_atomic <= $4::numeric + $5::numeric
      order by amount_atomic
    `, [chain, address, now, base.toString(), maxTail.toString()]);
    let tail = 1n;
    for (const entry of used.rows) {
      const value = BigInt(entry.tail);
      if (value === tail) tail += 1n;
      else if (value > tail) break;
    }
    if (tail > maxTail) return problem("quote_capacity", 503);
    await db.query("insert into crypto_assets (chain, asset) values ($1,$2) on conflict do nothing", [chain, asset]);
    const expires = new Date(now.getTime() + 15 * minute);
    const result = await db.query(`
      insert into crypto_quotes (order_id, chain, asset, receiving_address, refund_address, refund_method,
        amount_atomic, tail_atomic, valid_from, expires_at, reserved_until)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *
    `, [row.id, chain, asset, address, refund, input.method, (base + tail).toString(), tail.toString(),
      now, expires, new Date(expires.getTime() + 7 * 24 * 60 * minute)]);
    const quote = quoteRow.parse(result.rows[0]);
    if (config && row.acceptance_run) await freezeMockTransfers(db, row.acceptance_run, quote);
    return privateJson(presentQuote(quote, now), 201);
  });
}

export async function loadQuote(id: string) {
  return withDatabase(system, async (db) => {
    const { rows } = await db.query(`
      select q.*, o.acceptance_run from crypto_quotes q join orders o on o.id = q.order_id where q.id = $1
    `, [id]);
    const row = rows[0];
    if (!row) return null;
    const config = await fixture(db, z.string().nullable().parse(row.acceptance_run));
    return { quote: quoteRow.parse(row), config };
  });
}

export async function submitCrypto(order: Order, data: NonNullable<Awaited<ReturnType<typeof loadQuote>>>, input: z.infer<typeof submissionInput>) {
  const { quote, config } = data;
  const hash = transactionHash(quote.chain, input.hash);
  if (!hash) return problem("invalid_transaction_hash");
  const duplicate = await withDatabase(system, (db) => db.query("select 1 from crypto_submissions where tx_hash = $1", [hash]));
  if (duplicate.rowCount) return problem("duplicate_hash", 409);

  const spec = testAssets[quote.chain];
  if (quote.receiving_address !== spec.address || quote.asset !== spec.asset) return problem("unsupported_transaction");
  const amount = BigInt(quote.amount_atomic);
  const threshold = {
    chain: quote.chain, address: quote.receiving_address, asset: quote.asset, contract: spec.contract,
    validFrom: quote.valid_from.getTime(), expiresAt: quote.expires_at.getTime(), amountAtomic: amount, confirmations: spec.confirmations,
  };
  let transfer: Transfer | null;
  const mock = config?.transfers?.[hash];
  if (config) {
    if (!mock || (mock.quoteId && mock.quoteId !== quote.id)) return problem("unsupported_transaction");
    transfer = { ...mock, amountAtomic: BigInt(mock.amountAtomic) };
  } else {
    const { mode } = await resolveAdapter("chain-verifier");
    try {
      transfer = mode === "sandbox" ? await readTransfer(quote.chain, hash, quote.receiving_address) : null;
    } catch {
      return problem("chain_unavailable", 503);
    }
  }
  if (!transfer || transfer.amountAtomic <= 0n || transfer.amountAtomic >= 10n ** 28n) return problem("unsupported_transaction");
  const check = await mockChainVerifier({ [hash]: transfer }).verify(hash, threshold);
  if (check.reason === "asset_or_destination_mismatch") return problem("unsupported_transaction");
  if (transfer.confirmations < spec.confirmations) return problem("insufficient_confirmations");
  const code = check.reason === "outside_window" ? "outside_quote_window" :
    transfer.amountAtomic < amount ? "underpaid" : transfer.amountAtomic > amount ? "overpaid" : null;
  const refund = quote.refund_address ?? transfer.sender;
  const now = config ? new Date(config.clock) : new Date();

  return withDatabase(system, async (db) => {
    const row = await lockOrder(db, order.orderId);
    if (!row) return missing();
    const otherQuote = await db.query(`
      select 1 from crypto_quotes q join orders o on o.id = q.order_id
      where q.id <> $1 and q.chain = $2 and q.receiving_address = $3 and q.amount_atomic = $4
        and $5 between q.valid_from and q.expires_at and o.acceptance_run is not distinct from $6 limit 1
    `, [quote.id, quote.chain, quote.receiving_address, transfer.amountAtomic.toString(), new Date(transfer.blockTime), row.acceptance_run]);
    const prior = await db.query("select * from payments where order_id = $1", [row.id]);
    const attempt = prior.rows[0] ? attemptRow.parse(prior.rows[0]) : null;
    const outcome = code ?? (row.status !== "pending_payment" || (attempt && !expiredStripe(attempt)) ? "payment_requires_review" : null);
    const matched = !otherQuote.rowCount && matchesQuotedTransfer(threshold, transfer);
    // A public hash and invoice amount can match a quote without verifying who made the transfer.
    // Real exceptions therefore cannot authorize a refund to an address chosen on that quote.
    if (!mock?.quoteId && (!matched || outcome)) {
      await db.query(`
        insert into crypto_unmatched_transfers (chain, asset, tx_hash, amount_atomic, mined_at, received_at, acceptance_run)
        values ($1,$2,$3,$4,$5,$6,$7) on conflict (chain, tx_hash) do nothing
      `, [quote.chain, quote.asset, hash, transfer.amountAtomic.toString(), new Date(transfer.blockTime), now, row.acceptance_run]);
      return problem(otherQuote.rowCount ? "unsupported_transaction" : "payment_requires_review");
    }
    if (otherQuote.rowCount) return problem("unsupported_transaction");
    const submission = await db.query(`
      insert into crypto_submissions (tx_hash, quote_id, order_id, code)
      values ($1,$2,$3,$4) on conflict (tx_hash) do nothing
    `, [hash, quote.id, outcome ? null : row.id, outcome ? "pending_review" : "accepted"]);
    if (!submission.rowCount) return problem("duplicate_hash", 409);
    if (outcome) {
      // Mock transfers subtract one atomic unit. Manual refunds require the maintainer to settle fees separately.
      const net = transfer.amountAtomic - (config ? 1n : 0n);
      const dust = quote.asset === "BTC" ? 546n : 1n;
      if (refund && validAddress(quote.chain, refund) && net >= dust) {
        await db.query("insert into crypto_refunds (submission_hash, amount_atomic, address) values ($1,$2,$3)", [hash, net.toString(), refund]);
      }
      return problem(outcome);
    }

    const price = orderPrice(order);
    if (attempt) await archiveExpiredStripe(db, attempt, now);
    const inserted = await db.query(`
      insert into payments (order_id, method, provider_id, amount, currency, status, created_at)
      values ($1,'crypto',$2,$3,$4,'pending',$5)
      on conflict (order_id) do update set method = excluded.method, amount = excluded.amount, currency = excluded.currency,
        status = excluded.status, created_at = excluded.created_at, reservation_id = excluded.reservation_id,
        provider_id = excluded.provider_id, stripe_idempotency_key = null, stripe_return_origin = null, checkout_url = null, exception_code = null
      returning *
    `, [row.id, hash, price.amount, price.currency, now]);
    await db.query(`
      insert into payment_events (order_id, acceptance_run, provider_event_id, kind, received_at)
      values ($1,$2,$3,'crypto_verified',$4)
    `, [row.id, row.acceptance_run, "crypto:" + hash, now]);
    if (!await settle(db, attemptRow.parse(inserted.rows[0]), "crypto:" + hash, now)) throw new Error("Settlement transaction did not complete.");
    return privateJson({ status: "paid", isTest: true });
  });
}
