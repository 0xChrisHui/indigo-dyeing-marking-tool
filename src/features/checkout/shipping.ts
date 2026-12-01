import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { quoteDetails, quoteInput, type Quote, type QuoteInput } from "./input";
import { signPayload, verifyPayload } from "./signing";

const quoteLifetime = 15 * 60_000;
const positive = z.number().positive();
const cents = z.int().nonnegative().max(100_000_000);
const settingKeys = ["cn_shipping_flat", "international_domestic_cny_cents_per_kg", "usd_to_cny", "minimum_billable_weight_grams"];

function internationalCharges(grams: number, domesticRate: number, rate: number, fx: number) {
  // Use the configured decimal rate as a ratio so a half-cent rounds up exactly.
  const [mantissa = "", exponent = "0"] = fx.toString().split("e");
  const [whole = "", fraction = ""] = mantissa.split(".");
  const places = fraction.length - Number(exponent);
  const fxUnits = BigInt(whole + fraction) * 10n ** BigInt(Math.max(0, -places));
  const fxScale = 10n ** BigInt(Math.max(0, places));
  const divisor = 1000n * fxUnits;
  const domestic = BigInt(grams) * BigInt(domesticRate) * fxScale;
  const international = BigInt(grams) * BigInt(rate) * fxUnits;
  const total = (domestic + international + divisor / 2n) / divisor;
  const domesticFloor = domestic / divisor;
  const remaining = total - domesticFloor - international / divisor;
  // Allocate the first extra cent to the larger remainder, with domestic first on a tie.
  const domesticLeg = domesticFloor + BigInt(remaining === 2n ||
    (remaining === 1n && domestic % divisor >= international % divisor));
  return { domesticLeg: Number(domesticLeg), internationalLeg: Number(total - domesticLeg), total: Number(total) };
}

export async function shippingQuote(db: PoolClient, input: QuoteInput, now: Date, usRateOverride?: number): Promise<Quote | null> {
  const { country, region, cnDestination, category, quantity } = input;
  if (region === "cn" ? country !== (cnDestination === "mainland" ? "CN" : cnDestination === "hong-kong" ? "HK" : "") : Boolean(cnDestination)) {
    return null;
  }
  const { rows } = await db.query(`
    select
      (select grams from product_weights where category = $1) as grams,
      (select cents_per_kg from shipping_rates where country_code = $2 and currency = 'USD') as rate,
      (select jsonb_object_agg(setting_key, value) from settings where setting_key = any($3)) as settings
  `, [category, country, settingKeys]);
  const values = z.object({
    grams: z.int().positive(), rate: cents.nullable(), settings: z.record(z.string(), z.unknown()),
  }).parse(rows[0]);
  const grams = values.grams * quantity;
  const settings = values.settings;
  const rate = country === "US" ? usRateOverride ?? values.rate : values.rate;
  if (region !== "cn" && rate === null) return null;

  const fx = positive.parse(settings.usd_to_cny);
  const domestic = region === "cn";
  const billableGrams = domestic ? grams : Math.max(z.int().positive().parse(settings.minimum_billable_weight_grams), grams);
  const flat = domestic ? cents.parse(settings.cn_shipping_flat ?? 2000) : null;
  const charges = flat === null
    ? internationalCharges(billableGrams, cents.parse(settings.international_domestic_cny_cents_per_kg), rate ?? 0, fx)
    : { domesticLeg: flat, internationalLeg: 0, total: flat };
  return quoteDetails.parse({
    region, country, cnDestination, items: [{ category, weightKg: grams / 1000 }],
    billableGrams, ...charges,
    currency: domestic ? "CNY" : "USD", fx, quotedAt: now.toISOString(), expiresAt: new Date(now.getTime() + quoteLifetime).toISOString(),
  });
}

const quotedItem = z.object({ size: z.string(), usd: z.int().nonnegative(), cny: z.int().nonnegative() });
export type QuotedItem = z.infer<typeof quotedItem>;

const locked = z.object({ input: quoteInput, quote: quoteDetails, run: z.string().nullable(), item: quotedItem.optional() });
export function lockQuote(input: QuoteInput, quote: Quote, run?: string, item?: QuotedItem) {
  return signPayload("checkout.quote", { input, quote, run: run ?? null, item });
}

export function readQuote(token: string, input: QuoteInput, now: Date, run?: string) {
  const result = locked.safeParse(verifyPayload("checkout.quote", token));
  if (!result.success) return null;
  const saved = result.data;
  const keys = Object.keys(input) as (keyof QuoteInput)[];
  return saved.run === (run ?? null) && keys.every((key) => input[key] === saved.input[key]) &&
    Date.parse(saved.quote.quotedAt) <= now.getTime() && Date.parse(saved.quote.expiresAt) > now.getTime() ? { quote: saved.quote, item: saved.item } : null;
}

export async function destinationCountries(db: PoolClient) {
  const { rows } = await db.query(`
    select country_code from country_region_map where region_key <> 'cn'
    union select country_code from shipping_rates where currency = 'USD'
    order by country_code
  `);
  return rows.map(({ country_code }) => z.string().regex(/^[A-Z]{2}$/).parse(country_code));
}
