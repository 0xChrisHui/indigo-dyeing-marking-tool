import { notFound } from "next/navigation";
import { available } from "@/features/checkout/session";
import { formatAtomic } from "@/features/payments/model";
import { RefundActions } from "@/features/payments/refund-actions";
import { adminLedger, paymentsAdmin } from "@/features/payments/refunds";
import copy from "@/features/payments/messages/en.json";

export const metadata = { referrer: "no-referrer" as const };

export default async function AdminPayments() {
  const admin = available() ? await paymentsAdmin() : null;
  if (!admin) notFound();
  const { payments, refunds, unmatched } = await adminLedger(admin);
  return <div className="grid gap-6">
    <h1>{copy.ledger}</h1>
    <section className="grid gap-3">
      <h2>{copy.paymentDetails}</h2>
      {payments.length === 0 ? <p>{copy.noPayments}</p> : <ul className="grid gap-3">
        {payments.map((item) => <li key={item.reservation_id} className="card rounded-md">
          <p><bdi className="break-all">{item.order_id}</bdi></p>
          <p>{item.method === "stripe" ? "Stripe" : copy.crypto} · <bdi>
            {new Intl.NumberFormat("en", { style: "currency", currency: item.currency }).format(item.amount / 100)}
          </bdi> · {item.status}</p>
          {item.exception_code === "stripe_manual_refund_required" ? <>
            <p>Manual Stripe refund required</p>
            <p><bdi className="break-all">{item.provider_id}</bdi></p>
          </> : item.exception_code && <p>{item.exception_code}</p>}
        </li>)}
      </ul>}
    </section>
    {unmatched.length > 0 && <section className="grid gap-3">
      <h2>Unmatched transfers pending review</h2>
      <ul className="grid gap-3">
        {unmatched.map((entry) => <li key={entry.id} className="card rounded-md">
          <p><bdi className="break-all">{entry.tx_hash}</bdi></p>
          <p><bdi>{formatAtomic(entry.amount_atomic, entry.asset)} {entry.asset}</bdi> · {entry.chain}</p>
          <time dateTime={entry.mined_at.toISOString()}>{entry.mined_at.toISOString()}</time>
        </li>)}
      </ul>
    </section>}
    <section className="grid gap-3">
      <h2>{copy.refunds}</h2>
      {refunds.length === 0 ? <p>{copy.noRefunds}</p> : <ul className="grid gap-3">
        {refunds.map((refund) => <li key={refund.id} className="card grid max-w-xl gap-3 rounded-md">
          <p>{copy.refundStates[refund.status]}</p>
          <p><bdi className="break-all">{refund.address}</bdi></p>
          <p><bdi>{formatAtomic(refund.amount_atomic, refund.asset)} {refund.asset}</bdi></p>
          <RefundActions id={refund.id} status={refund.status} />
        </li>)}
      </ul>}
    </section>
  </div>;
}
