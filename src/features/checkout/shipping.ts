import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { quoteDetails, quoteInput, type Quote, type QuoteInput } from "./input";
import { signPayload, verifyPayload } from "./signing";

const quoteLifetime = 15 * 60_000;
const positive = z.number().positive();
const cents = z.int().nonnegative().max(100_000_000);
const settingKeys = ["cn_shipping_flat", "international_domestic_cny_cents_per_kg", "usd_to_cny", "minimum_billable_weight_grams"];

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
  const domesticExact = domestic
    ? cents.parse(settings.cn_shipping_flat ?? 2000)
    : billableGrams * cents.parse(settings.international_domestic_cny_cents_per_kg) / (1000 * fx);
  const internationalExact = domestic ? 0 : billableGrams * (rate ?? 0) / 1000;
  const total = Math.round(domesticExact + internationalExact);
  const domesticFloor = Math.floor(domesticExact);
  const internationalFloor = Math.floor(internationalExact);
  const remaining = total - domesticFloor - internationalFloor;
  // Allocate the first extra cent to the larger fractional remainder, with domestic first on a tie.
  const domesticLeg = domesticFloor + Number(remaining === 2 ||
    (remaining === 1 && domesticExact - domesticFloor >= internationalExact - internationalFloor));
  const internationalLeg = total - domesticLeg;
  return quoteDetails.parse({
    region, country, cnDestination, items: [{ category, weightKg: grams / 1000 }],
    billableGrams, domesticLeg, internationalLeg, total,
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
