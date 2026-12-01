import { z } from "zod";
import { orderStatus, productCategory, regionKey, shippingQuote } from "@/lib/contracts";
import { hongKongAreas, type HongKongArea } from "./hong-kong-areas";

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
// A NUL or other control character (tab and line breaks are fine) makes PostgreSQL reject the jsonb document, and its
// error context repeats the surrounding address text, so refuse them before anything is stored.
export const freeText = (max: number) => z.string().trim().min(1).max(max)
  .refine((value) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value), "Remove control characters.");
const address = {
  recipient: freeText(80),
  detail: freeText(250),
  district: freeText(80),
};
export const mainland = z.strictObject({
  ...address, phone: z.string().regex(/^1[0-9]{10}$/),
  province: freeText(80), city: freeText(80),
});
export const hongKong = z.strictObject({
  ...address, phone: z.string().regex(/^\+852[0-9]{8}$/), area: z.enum(Object.keys(hongKongAreas) as HongKongArea[]),
}).refine(({ area, district }) => hongKongAreas[area].districts.includes(district), {
  path: ["district"], message: "Choose a district within the selected area.",
});
export const transitionInput = z.strictObject({ state: orderStatus, expectedVersion: version });
export const lookupToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export type QuoteInput = z.infer<typeof quoteInput>;
export type Quote = z.infer<typeof quoteDetails>;
export type OrderInput = z.infer<typeof orderInput>;
