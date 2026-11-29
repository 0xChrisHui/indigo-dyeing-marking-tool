import { z } from "zod";
import { orderStatus, productCategory, regionKey, shippingQuote } from "@/lib/contracts";

export const cnDestination = z.enum(["mainland", "hong-kong"]);
export const version = z.int().positive();
const country = z.string().regex(/^[A-Z]{2}$/);
const quantity = z.int().min(1).max(100);
export const quoteInput = z.object({
  region: regionKey.default("us"), country, cnDestination: cnDestination.optional(), category: productCategory, quantity,
});
export const quoteDetails = shippingQuote.extend({ fx: z.number().positive(), billableGrams: z.int().positive() });
export const orderInput = quoteInput.omit({ category: true }).extend({
  product: productCategory, size: z.string().trim().min(1).max(64), cartId: z.uuid(), previewId: z.uuid(),
  confirmations: z.tuple([z.literal(true), z.literal(true), z.literal(true)]), email: z.email().max(254),
  address: z.unknown().optional(), quoteToken: z.string().max(1600).optional(),
});
const address = {
  recipient: z.string().trim().min(1).max(80),
  detail: z.string().trim().min(1).max(250),
  district: z.string().trim().min(1).max(80),
};
export const mainland = z.strictObject({
  ...address, phone: z.string().regex(/^1[0-9]{10}$/),
  province: z.string().trim().min(1).max(80), city: z.string().trim().min(1).max(80),
});
export const hongKong = z.strictObject({
  ...address, phone: z.string().regex(/^\+852[0-9]{8}$/), area: z.enum(["hong-kong-island", "kowloon", "new-territories"]),
});
export const transitionInput = z.strictObject({ state: orderStatus, expectedVersion: version });
export const lookupToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export type QuoteInput = z.infer<typeof quoteInput>;
export type Quote = z.infer<typeof quoteDetails>;
export type OrderInput = z.infer<typeof orderInput>;
