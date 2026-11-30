"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type { RegionKey } from "@/lib/contracts";
import { AddressFields, control } from "./address-fields";
import type { Quote } from "./input";
import type { PriceOptions } from "./prices";
import type { QuotedItem } from "./shipping";

type Product = "scarf" | "t-shirt" | "tote";
type QuoteState = { status: "unsupported" | "error" } | { status: "ready"; quote: Quote & { item: QuotedItem; quoteToken: string }; received: number };
type Props = {
  region: RegionKey; canOrder: boolean; fixtureCart?: string; previewId?: string;
  defaultCountry: string; destinations: { code: string; label: string }[]; prices: PriceOptions;
};
const confirmationKeys = ["illustration", "rights", "taxes"] as const;
const cartIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function pendingCartForEntry(previewId: string) {
  const pending: { previewId?: unknown; id?: unknown } | undefined = window.history.state?.indigoCheckoutCart;
  if (pending?.previewId === previewId && typeof pending.id === "string" && cartIdPattern.test(pending.id)) return pending.id;
}

function cartForEntry(previewId: string) {
  const pending = pendingCartForEntry(previewId);
  if (pending) return pending;
  // Persist before sending the request. Reload keeps the cart, while a new checkout entry gets a new one.
  const id = window.crypto.randomUUID();
  window.history.replaceState({ ...window.history.state, indigoCheckoutCart: { previewId, id } }, "");
  return id;
}

export function CheckoutForm({ region, canOrder, fixtureCart, previewId, defaultCountry, destinations, prices }: Props) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const router = useRouter();
  const [product, setProduct] = useState<Product>("scarf");
  const [size, setSize] = useState(prices.scarf[0]?.size ?? "");
  const [country, setCountry] = useState(defaultCountry);
  const [cnDestination, setDestination] = useState<"mainland" | "hong-kong">("mainland");
  const [quantity, setQuantity] = useState("1");
  const [confirmations, setConfirmations] = useState([false, false, false]);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<{ key: string; result: QuoteState }>();
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const missingCart = useRef<string | null>(null);
  const domestic = region === "cn";
  const query = new URLSearchParams({ region, category: product, size, quantity, country: domestic ? cnDestination === "mainland" ? "CN" : "HK" : country });
  if (domestic) query.set("cnDestination", cnDestination);
  const queryString = query.toString();
  const quoteKey = queryString + ":" + refresh;
  const result = state?.key === quoteKey ? state.result : undefined;
  const quote = result?.status === "ready" ? result.quote : undefined;
  const [expiredKey, setExpiredKey] = useState<string>();
  const expired = expiredKey === quoteKey;

  useEffect(() => {
    if (!canOrder) return;
    const controller = new AbortController();
    const update = (value: QuoteState) => {
      if (!controller.signal.aborted) setState({ key: quoteKey, result: value });
    };
    async function fetchQuote() {
      try {
        const pending = previewId && !fixtureCart ? pendingCartForEntry(previewId) : undefined;
        if (pending && missingCart.current !== pending) {
          const response = await fetch("/api/orders?cartId=" + pending, { signal: controller.signal });
          if (response.ok) {
            const order: { id: string; region: RegionKey } = await response.json();
            if (!controller.signal.aborted) router.replace("/" + order.region + "/orders/" + order.id);
            return;
          }
          if (response.status !== 404) {
            update({ status: "error" });
            return;
          }
          if (!controller.signal.aborted) missingCart.current = pending;
        }
        if (!size || !/^[1-9]\d*$/.test(quantity) || Number(quantity) > 100) return;
        const response = await fetch("/api/shipping/quote?" + queryString, { signal: controller.signal });
        if (response.ok) update({ status: "ready", quote: await response.json(), received: Date.now() });
        else {
          const unsupported = response.status === 422 && (await response.json()).code === "destination_unsupported";
          update({ status: unsupported ? "unsupported" : "error" });
        }
      } catch {
        update({ status: "error" });
      }
    }
    void fetchQuote();
    return () => controller.abort();
  }, [canOrder, fixtureCart, previewId, size, quantity, queryString, quoteKey, router]);

  useEffect(() => {
    if (result?.status !== "ready") return;
    const lifetime = Date.parse(result.quote.expiresAt) - Date.parse(result.quote.quotedAt);
    const timer = window.setTimeout(() => setExpiredKey(quoteKey), Math.max(0, result.received + lifetime - Date.now()));
    return () => window.clearTimeout(timer);
  }, [quoteKey, result]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!previewId || !quote || expired || submitting || !confirmations.every(Boolean)) return;
    const fields = new FormData(event.currentTarget);
    const email = fields.get("email");
    fields.delete("email");
    setSubmitError("");
    setSubmitting(true);
    try {
      const cartId = fixtureCart ?? cartForEntry(previewId);
      missingCart.current = null;
      const response = await fetch("/api/orders", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          region, cartId, previewId, product, size, country: quote.country, quantity: Number(quantity),
          confirmations, email, quoteToken: quote.quoteToken, cnDestination: quote.cnDestination,
          address: domestic ? Object.fromEntries(fields) : undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (data.code === "quote_invalid_or_expired") setExpiredKey(quoteKey);
        else if (data.code === "quote_item_required") setSubmitError(t("reloadQuote"));
        else setSubmitError(data.code === "invalid_address" ? t("invalidAddress") : t("error"));
        return;
      }
      router.replace("/" + region + "/orders/" + data.id);
    } catch {
      setSubmitError(t("error"));
    } finally {
      setSubmitting(false);
    }
  }

  const formatPrice = new Intl.NumberFormat(locale, { style: "currency", currency: quote?.currency ?? "USD" });
  const itemTotal = quote ? Number(quantity) * (domestic ? quote.item.cny : quote.item.usd) : undefined;
  return (
    <form onSubmit={submit} className="card grid max-w-3xl gap-5 rounded-md">
      <p className="text-muted-foreground">{t("prices")}</p>
      {!previewId && <Link className="underline" href={`/${region}/customize`}>{t("choosePreview")}</Link>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label>{t("product")}
          <select className={control} value={product} onChange={(event) => {
            const next = event.target.value as Product;
            setProduct(next);
            setSize(prices[next][0]?.size ?? "");
          }}>{(Object.keys(prices) as Product[]).map((category) => <option key={category} value={category}>{t(category)}</option>)}</select>
        </label>
        <label>{t("size")}
          <select className={control} value={size} onChange={(event) => setSize(event.target.value)}>
            {prices[product].map((item) => <option key={item.size} value={item.size}>{item.size}</option>)}
          </select>
        </label>
        {domestic ? <label>{t("destination")}
          <select className={control} value={cnDestination} onChange={(event) => setDestination(event.target.value === "mainland" ? "mainland" : "hong-kong")}>
            <option value="mainland">{t("mainland")}</option><option value="hong-kong">{t("hongKong")}</option>
          </select>
        </label> : <label>{t("country")}
          <select className={control} value={country} onChange={(event) => setCountry(event.target.value)}>
            {destinations.map(({ code, label }) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>}
        <label>{t("quantity")}
          <input className={control} type="number" min={1} max={100} required value={quantity} onChange={(event) => setQuantity(event.target.value)} />
        </label>
      </div>
      <div role="status" aria-label={t("shipping")} className="rounded bg-muted px-3 py-2">
        {t("shipping")}{" "}
        {quote && !expired && <bdi>{formatPrice.format(quote.total / 100)}</bdi>}
        {canOrder && !result && /^[1-9]\d*$/.test(quantity) && Number(quantity) <= 100 && t("pending")}
        {!canOrder && t("unavailable")}
        {expired && t("quoteExpired")}
        {result?.status === "error" && t("error")}
      </div>
      {quote && !expired && itemTotal !== undefined && <dl className="grid gap-2">
        <div className="flex flex-wrap justify-between gap-x-3"><dt>{t("itemsTotal")}</dt><dd><bdi>{formatPrice.format(itemTotal / 100)}</bdi></dd></div>
        <div className="flex flex-wrap justify-between gap-x-3 font-medium"><dt>{t("orderTotal")}</dt><dd><bdi>{formatPrice.format((itemTotal + quote.total) / 100)}</bdi></dd></div>
      </dl>}
      {(expired || result?.status === "error") && <div>
        <Button type="button" variant="outline" onClick={() => {
          missingCart.current = null;
          setRefresh(refresh + 1);
        }}>{t("refreshQuote")}</Button>
      </div>}
      {result?.status === "unsupported" && <div><p>{t("unsupported")}</p><Link className="underline" href={`/${region}/contact`}>{t("contact")}</Link></div>}
      {domestic && <>
        <p>{t("domesticDelivery")}</p>
        <AddressFields key={cnDestination} destination={cnDestination} />
      </>}
      <div className="grid gap-2">
        {confirmationKeys.map((key, index) => <label key={key} className="flex items-start gap-2">
          <input className="mt-1 size-4 shrink-0" type="checkbox" required checked={confirmations[index]}
            onChange={(event) => setConfirmations(confirmations.map((checked, i) => i === index ? event.target.checked : checked))} />
          <span>{t(key)}</span>
        </label>)}
      </div>
      <label>{t("email")}
        <input className={control} name="email" type="email" autoComplete="email" dir="ltr" maxLength={254} required />
      </label>
      {submitError && <p role="alert">{submitError}</p>}
      <div>
        <Button type="submit" disabled={!previewId || !quote || expired || !size || !confirmations.every(Boolean) || submitting}>
          {t("place")}
        </Button>
      </div>
    </form>
  );
}
