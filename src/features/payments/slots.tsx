"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { formatAtomic, type QuoteView } from "./model";
import { qrPath } from "./qr";

type Props = {
  orderId?: string;
  total?: string;
  initialQuote?: QuoteView;
  paid?: boolean;
  isTest?: boolean;
  // An element rendered by another module (the Rice option, 2026-11-30 contract) shown with the payment methods.
  extension?: ReactNode;
};
type Result = { code?: string; checkoutUrl?: string; quote?: QuoteView };

async function post(path: string, body: object) {
  const response = await fetch("/api/payments/" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) return { code: typeof data.code === "string" ? data.code : "payment_unavailable" };
  if (path === "crypto/quotes") return { quote: data as QuoteView };
  return { checkoutUrl: typeof data.checkoutUrl === "string" ? data.checkoutUrl : undefined };
}

const control = "min-h-11 min-w-0 rounded-md border border-border bg-surface px-3 text-foreground";

function useCountdown(seconds: number, quoteId?: string) {
  const [remaining, setRemaining] = useState(seconds);
  useEffect(() => {
    if (!quoteId || seconds === 0) return;
    const end = Date.now() + seconds * 1000;
    const update = () => setRemaining(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [quoteId, seconds]);
  return remaining;
}

function QuoteInstructions({ quote }: { quote: QuoteView }) {
  const t = useTranslations("payments");
  const remaining = useCountdown(quote.remainingSeconds, quote.id);
  const timer = <span role="timer" dir="ltr">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</span>;
  return <>
    <p>{t("timeRemaining")} {timer}</p>
    {remaining === 0 ? <p role="status">{t("expiredQuote")}</p> : <>
        <p>{t("testnet")}</p>
        <div>
          <p>{t("receivingAddress")}</p>
          <p role="status" aria-label={t("receivingAddress")} className="break-all"><bdi dir="ltr">{quote.address}</bdi></p>
        </div>
        <svg role="img" aria-label={t("qr")} viewBox="-4 -4 41 41" className="size-40" shapeRendering="crispEdges">
          <rect x="-4" y="-4" width="41" height="41" className="fill-surface" />
          <path d={qrPath(quote.address)} className="fill-foreground" />
        </svg>
        <div>
          <p>{t("amountDue")}</p>
          <p role="status" aria-label={t("amountDue")}><bdi dir="ltr">{formatAtomic(quote.amountAtomic, quote.asset)} {quote.asset}</bdi></p>
          <p>{t("tail")} <bdi dir="ltr">{formatAtomic(quote.tailAtomic, quote.asset)} {quote.asset}</bdi></p>
        </div>
        <p>{t("exactAmount")}</p>
        <p>{t("networkWarning")}</p>
        <p>{t("fees")}</p>
    </>}
  </>;
}

export function PaymentMethodsSlot({ orderId, total, initialQuote, paid: alreadyPaid, isTest, extension }: Props = {}) {
  const t = useTranslations("payments");
  const [channel, setChannel] = useState<"card" | "crypto" | null>(initialQuote ? "crypto" : null);
  const [chainAsset, setChainAsset] = useState("");
  const [method, setMethod] = useState<"wallet" | "exchange" | null>(null);
  const [useSender, setUseSender] = useState(false);
  const [refundAddress, setRefundAddress] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [hash, setHash] = useState("");
  const [quote, setQuote] = useState(initialQuote);
  const [paid, setPaid] = useState(Boolean(alreadyPaid));
  const [pendingCard, setPendingCard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [chain, asset] = chainAsset.split(":");
  const requireAddress = method === "exchange" || chain === "bitcoin-testnet3";
  const valid = chain === "sepolia" ? /^0x[0-9a-f]{40}$/i : /^(?:tb1[0-9a-z]{7,71}|[mn2][1-9A-HJ-NP-Za-km-z]{25,34})$/i;
  const quoteReady = Boolean(chain && method && (requireAddress ? valid.test(refundAddress) && refundAddress === confirmation : useSender));

  async function execute(action: string, data: object, onSuccess: (result: Result) => void) {
    setError("");
    setBusy(true);
    try {
      const result = await post(action, data);
      if (result.code) setError(result.code);
      else onSuccess(result);
    } catch {
      setError("payment_unavailable");
    } finally {
      setBusy(false);
    }
  }

  function requestQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void execute("crypto/quotes", { orderId, chain, asset, method, useSender: !requireAddress && useSender,
      refundAddress: requireAddress ? refundAddress : undefined, confirmRefundAddress: requireAddress ? confirmation : undefined },
    ({ quote: created }) => {
      if (!created) return;
      setQuote(created);
      const url = new URL(window.location.href);
      url.searchParams.set("quoteId", created.id);
      window.history.replaceState(null, "", url);
    });
  }

  return <section className="grid max-w-xl gap-4">
    <h1>{t("heading")}</h1>
    {(!orderId || paid) && <p role="status">{paid ? (isTest || !alreadyPaid ? t("testOrder") : t("paid")) : t("missingOrder")}</p>}
    {total && !paid && <p>{t("orderTotal")} <bdi>{total}</bdi></p>}
    {orderId && !paid && <>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant={channel === "card" ? "primary" : "outline"} aria-pressed={channel === "card"}
          disabled={busy} onClick={() => { setChannel("card"); setError(""); }}>{t("card")}</Button>
        <Button type="button" variant={channel === "crypto" ? "primary" : "outline"} aria-pressed={channel === "crypto"}
          disabled={busy} onClick={() => { setChannel("crypto"); setError(""); }}>{t("crypto")}</Button>
      </div>
      {channel === "card" && <div className="card grid justify-items-start gap-3 rounded-md">
        <p>{t("sandboxCard")}</p>
        <Button type="button" disabled={busy} onClick={() => void execute("stripe/intents", { orderId }, ({ checkoutUrl }) => {
          if (checkoutUrl) window.location.assign(checkoutUrl);
          else setPendingCard(true);
        })}>{t("payNow")}</Button>
        {pendingCard && <p role="status">{t("awaitingPayment")}</p>}
      </div>}
      {channel === "crypto" && !quote && <form className="card grid justify-items-stretch gap-4 rounded-md" onSubmit={requestQuote}>
        <label className="grid gap-1">
          {t("chainAsset")}
          <select className={control} value={chainAsset} onChange={(event) => { setChainAsset(event.target.value); setUseSender(false); }}>
            <option value="">{t("chooseNetwork")}</option>
            <option value="sepolia:USDC">Sepolia · USDC</option>
            <option value="bitcoin-testnet3:BTC">Bitcoin testnet3 · BTC</option>
          </select>
        </label>
        <fieldset className="grid gap-2">
          <legend>{t("transferMethod")}</legend>
          <label className="flex items-center gap-2"><input type="radio" name="crypto-method" checked={method === "wallet"}
            onChange={() => setMethod("wallet")} />{t("wallet")}</label>
          <label className="flex items-center gap-2"><input type="radio" name="crypto-method" checked={method === "exchange"}
            onChange={() => setMethod("exchange")} />{t("exchange")}</label>
        </fieldset>
        {chain && method && (requireAddress ? <>
          <p>{t("refundWarning")}</p>
          <label className="grid gap-1">
            {t("refundAddress")}
            <input className={control} dir="ltr" autoComplete="off" spellCheck={false} maxLength={90} value={refundAddress}
              onChange={(event) => setRefundAddress(event.target.value.trim())} />
          </label>
          <label className="grid gap-1">
            {t("confirmRefundAddress")}
            <input className={control} dir="ltr" autoComplete="off" spellCheck={false} maxLength={90} value={confirmation}
              onChange={(event) => setConfirmation(event.target.value.trim())} />
          </label>
        </> : <label className="flex items-center gap-2">
          <input type="checkbox" checked={useSender} onChange={(event) => setUseSender(event.target.checked)} />
          {t("useSender")}
        </label>)}
        <Button type="submit" disabled={!quoteReady || busy}>{t("showDetails")}</Button>
      </form>}
      {channel === "crypto" && quote && <section className="card grid gap-3 rounded-md">
        <h2>{quote.chain === "sepolia" ? "Sepolia · USDC" : "Bitcoin testnet3 · BTC"}</h2>
        <QuoteInstructions key={quote.id} quote={quote} />
        <form className="grid gap-3" onSubmit={(event) => {
          event.preventDefault();
          void execute("crypto/submissions", { quoteId: quote.id, hash }, () => setPaid(true));
        }}>
          <label className="grid gap-1">
            {t("hash")}
            <input className={control} dir="ltr" autoComplete="off" spellCheck={false} maxLength={66} value={hash}
              onChange={(event) => setHash(event.target.value)} />
          </label>
          <Button type="submit" disabled={busy || !hash.trim()}>{t("submit")}</Button>
        </form>
      </section>}
    </>}
    {extension}
    {error && <p role="alert">{t.has("errors." + error) ? t("errors." + error) : t("errors.payment_unavailable")}</p>}
  </section>;
}
