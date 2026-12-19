import "server-only";
import { z } from "zod";
import { productCategory } from "@/lib/contracts";
import { withDatabase } from "@/lib/db/server";
import { staffActor, type Staff } from "./access";
import { activity, system } from "./model";

const cents = z.int().min(0).max(100_000_000);
const positive = z.number().positive().max(100_000);
const keys = {
  cnShippingFlat: "cn_shipping_flat", domesticCentsPerKg: "international_domestic_cny_cents_per_kg",
  usdToCny: "usd_to_cny", ricePerCny: "rice_per_cny", riceDemoAmount: "rice_demo_amount",
  pauseEnabled: "order_pause_enabled", pauseDays: "order_pause_days",
} as const;
const defaults = { cnShippingFlat: 2000, domesticCentsPerKg: 2000, usdToCny: 6.7, ricePerCny: 10, riceDemoAmount: 10,
  pauseEnabled: false, pauseDays: 7 };
const fields = z.object({
  cnShippingFlat: cents, domesticCentsPerKg: cents, usdToCny: positive, ricePerCny: positive,
  riceDemoAmount: z.int().min(1).max(1_000_000), pauseEnabled: z.boolean(), pauseDays: z.int().min(0).max(365),
});
export const settingsInput = z.strictObject({
  ...fields.shape,
  weight: z.strictObject({ category: productCategory, grams: z.int().min(1).max(100_000) }),
  price: z.strictObject({ product: z.string().regex(/^[a-z0-9-]{1,80}$/), size: z.string().min(1).max(64), cnyCents: cents }),
}).partial().refine((value) => {
  const count = Object.keys(value).length;
  return count > 0 && (!(value.weight || value.price) || count === 1);
});
export const rateInput = z.strictObject({ centsPerKg: cents });
const rateRow = z.object({ country_code: z.string().regex(/^[A-Z]{2}$/), cents_per_kg: cents, currency: z.string() });
const weightRow = z.object({ category: z.string(), grams: z.int().positive() });
const priceRow = z.object({ product_slug: z.string(), size: z.string(), cny_cents: cents.nullable() });

export async function settingsFor(staff: Staff) {
  return withDatabase(staffActor(staff), async (db) => {
    const settings = await db.query<{ setting_key: string; value: unknown }>(
      "select setting_key, value from settings where setting_key = any($1)", [Object.values(keys)]);
    const values = new Map(settings.rows.map((row) => [row.setting_key, row.value]));
    const result = { ...defaults };
    const raw = Object.fromEntries(Object.entries(keys).map(([key, column]) => [key, staff.fixture?.settings[key] ?? values.get(column)]));
    const { rows: rates } = await db.query("select country_code, cents_per_kg, currency from shipping_rates order by country_code");
    const { rows: weights } = await db.query("select category, grams from product_weights order by category");
    const { rows: prices } = await db.query("select product_slug, size, cny_cents from product_prices order by product_slug, size");
    for (const key of Object.keys(keys) as (keyof typeof keys)[]) {
      const validated = fields.shape[key].safeParse(raw[key]);
      if (validated.success) Object.assign(result, { [key]: validated.data });
    }
    const shippingRates = Object.fromEntries(rateRow.array().parse(rates).map((rate) => [
      rate.country_code, cents.safeParse(staff.fixture?.settings["shipping:" + rate.country_code]).data ?? rate.cents_per_kg,
    ]));
    return { ...result, shippingRates, weights: weightRow.array().parse(weights), prices: priceRow.array().parse(prices) };
  });
}

export async function changeSettings(staff: Staff, input: z.infer<typeof settingsInput>) {
  return withDatabase(staff.fixture ? system : staffActor(staff), async (db) => {
    const patch = fields.partial().parse(input);
    if (staff.fixture) {
      if (input.weight || input.price) return false;
      await db.query("update admin_fixture_runs set settings = settings || $2::jsonb where run_id = $1",
        [staff.fixture.run_id, patch]);
    } else {
      const entries = Object.entries(patch).map(([key, value]) => [keys[key as keyof typeof keys], value] as const);
      // Return before making any edit if a configured row is missing.
      if (entries.length) {
        const rows = await db.query("select setting_key from settings where setting_key = any($1) for update",
          [entries.map(([key]) => key)]);
        if (rows.rowCount !== entries.length) return false;
      }
      if (input.weight) {
        const edited = await db.query("update product_weights set grams = $2 where category = $1 returning category",
          [input.weight.category, input.weight.grams]);
        if (!edited.rowCount) return false;
      }
      if (input.price) {
        const edited = await db.query("update product_prices set cny_cents = $3 where product_slug = $1 and size = $2 returning product_slug",
          [input.price.product, input.price.size, input.price.cnyCents]);
        if (!edited.rowCount) return false;
      }
      for (const [key, value] of entries) await db.query(
        "update settings set value = $2::jsonb, updated_at = now() where setting_key = $1", [key, JSON.stringify(value)]);
    }
    await activity(db, { run: staff.fixture?.run_id, actor: staff.id, kind: "settings_updated", at: staff.fixture?.clock ?? new Date() });
    return true;
  });
}

export async function changeRate(staff: Staff, country: string, centsPerKg: number) {
  if (!/^[A-Z]{2}$/.test(country)) return false;
  return withDatabase(staff.fixture ? system : staffActor(staff), async (db) => {
    if (staff.fixture) {
      const existing = await db.query("select country_code from shipping_rates where country_code = $1", [country]);
      if (!existing.rowCount) return false;
      await db.query("update admin_fixture_runs set settings = settings || $2::jsonb where run_id = $1",
        [staff.fixture.run_id, { ["shipping:" + country]: centsPerKg }]);
    } else {
      const edited = await db.query("update shipping_rates set cents_per_kg = $2 where country_code = $1 returning country_code",
        [country, centsPerKg]);
      if (!edited.rowCount) return false;
    }
    await activity(db, { run: staff.fixture?.run_id, actor: staff.id, subject: country, kind: "shipping_rate_updated",
      at: staff.fixture?.clock ?? new Date() });
    return true;
  });
}
