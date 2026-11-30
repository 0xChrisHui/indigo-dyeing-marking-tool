import "server-only";
import { z } from "zod";
import { adminIdentity } from "@/lib/access";
import { resolveAdapter } from "@/lib/adapters/resolver";
import { testAssets } from "@/lib/crypto/addresses";
import { missing, privateJson } from "@/features/customize/http";
import { adminFixture } from "./acceptance";
import { normalizeAddress } from "./address";
import { readTransfer } from "./adapters/chain";
import { problem, transactionHash } from "./crypto";
import { atomic, attemptRow, chains, refundRow, uuid } from "./model";
import { fixture, system, withDatabase } from "./store";

export async function paymentsAdmin() {
  const identity = await adminIdentity();
  if (identity?.role !== "admin" && identity?.role !== "maker") return null;
  const run = await adminFixture();
  // On an automatic test target every admin is scoped to one registered, token-authorised run; a fixture admin whose run
  // cookie is missing or expired must not fall through to the unscoped ledger. Only manual-test (and regular sessions
  // outside the automatic target) are unscoped.
  if (process.env.TARGET_KIND === "test" && !run) return null;
  return { actor: identity.id, run: run?.runId ?? null };
}
type Admin = NonNullable<Awaited<ReturnType<typeof paymentsAdmin>>>;

const refundQuery = `
  select r.*, q.chain, q.asset, q.receiving_address, o.acceptance_run from crypto_refunds r
  join crypto_submissions s on s.tx_hash = r.submission_hash
  join crypto_quotes q on q.id = s.quote_id join orders o on o.id = q.order_id
  where o.acceptance_run is not distinct from $1
`;
const unmatchedRow = z.object({
  id: uuid, chain: chains, asset: z.enum(["BTC", "USDC"]), tx_hash: z.string(), amount_atomic: atomic, mined_at: z.date(),
});

export function adminLedger(admin: Admin) {
  return withDatabase(system, async (db) => {
    const payments = await db.query(`
      select p.reservation_id, p.order_id, p.provider_id, p.method, p.amount, p.currency, p.status, p.exception_code, p.created_at
      from payments p join orders o on o.id = p.order_id where o.acceptance_run is not distinct from $1
      union all
      select p.reservation_id, p.order_id, p.provider_id, 'stripe', p.amount, p.currency, p.status, p.exception_code, p.created_at
      from stripe_attempt_history p join orders o on o.id = p.order_id where o.acceptance_run is not distinct from $1
      order by created_at desc limit 100
    `, [admin.run]);
    const ledgerPayment = attemptRow.omit({ checkout_url: true, stripe_idempotency_key: true, paid_unconfirmed_since: true });
    const refunds = await db.query(refundQuery + " order by q.valid_from desc limit 100", [admin.run]);
    const unmatched = await db.query(`
      select u.id, u.chain, u.asset, u.tx_hash, u.amount_atomic, u.mined_at
      from crypto_unmatched_transfers u
      where u.acceptance_run is not distinct from $1
        and not exists (select 1 from crypto_submissions s where s.tx_hash = u.tx_hash)
      order by u.received_at desc limit 100
    `, [admin.run]);
    return {
      payments: ledgerPayment.array().parse(payments.rows), refunds: refundRow.array().parse(refunds.rows),
      unmatched: unmatchedRow.array().parse(unmatched.rows),
    };
  });
}

export async function approveRefund(admin: Admin, id: string) {
  return withDatabase(system, async (db) => {
    const { rows } = await db.query(refundQuery + " and r.id = $2 for update of r", [admin.run, id]);
    if (!rows[0]) return missing();
    const refund = refundRow.parse(rows[0]);
    if (refund.status === "pending_approval") {
      await db.query("update crypto_refunds set status = 'awaiting_signature', approved_by = $2 where id = $1", [id, admin.actor]);
      await db.query("insert into audit_log (event_kind, actor_id, subject_id) values ('crypto_refund_approved',$1,$2)", [admin.actor, id]);
    }
    return privateJson({ status: refund.status === "pending_approval" ? "awaiting_signature" : refund.status });
  });
}

export async function recordRefund(admin: Admin, id: string, submittedHash: string) {
  const record = await withDatabase(system, async (db) => {
    const { rows } = await db.query(refundQuery + " and r.id = $2", [admin.run, id]);
    return rows[0] ? { refund: refundRow.parse(rows[0]), config: await fixture(db, admin.run) } : null;
  });
  if (!record) return missing();
  const { refund, config } = record;
  const hash = transactionHash(refund.chain, submittedHash);
  if (!hash) return problem("invalid_transaction_hash");
  if (refund.status === "refunded" && refund.tx_hash === hash) return privateJson({ status: "refunded" });
  if (refund.status !== "awaiting_signature") return problem("refund_not_awaiting_signature", 409);

  try {
    if (config) {
      if (config.refundHash !== hash) return problem("unsupported_transaction");
    } else {
      const { mode } = await resolveAdapter("chain-verifier");
      const spec = testAssets[refund.chain];
      const returned = mode === "sandbox" ? await readTransfer(refund.chain, hash, refund.address) : null;
      if (!returned?.sender || returned.amountAtomic !== BigInt(refund.amount_atomic) ||
          normalizeAddress(refund.chain, returned.sender) !== normalizeAddress(refund.chain, refund.receiving_address) ||
          returned.confirmations < spec.confirmations) return problem("unsupported_transaction");
    }
  } catch {
    return problem("chain_unavailable", 503);
  }

  return withDatabase(system, async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["payments:refund:" + hash]);
    const previous = await db.query("select id from crypto_refunds where tx_hash = $1", [hash]);
    if (previous.rows[0]) return previous.rows[0].id === id ? privateJson({ status: "refunded" }) : problem("duplicate_hash", 409);
    const changed = await db.query(`
      update crypto_refunds set status = 'refunded', tx_hash = $2 where id = $1 and status = 'awaiting_signature'
    `, [id, hash]);
    if (!changed.rowCount) return problem("refund_not_awaiting_signature", 409);
    await db.query("insert into audit_log (event_kind, actor_id, subject_id) values ('crypto_refund_recorded',$1,$2)", [admin.actor, id]);
    return privateJson({ status: "refunded" });
  });
}
