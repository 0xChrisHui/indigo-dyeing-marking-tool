import { z } from "zod";

const shippingRates = z.record(z.string().regex(/^[A-Z]{2}$/), z.int().nonnegative().max(100_000_000));

export function shippingRatesSeedInput(value: unknown): string {
  return JSON.stringify(shippingRates.parse(value));
}
