import { z } from "zod";

export const regionKey = z.enum(["eu", "us", "latam", "me", "cn", "global"]);
export const locale = z.enum(["en", "es", "ar", "zh", "zh-Hant"]);
export const currency = z.string().regex(/^[A-Z]{3}$/);
const id = z.string().min(1).max(128);
const time = z.iso.datetime();
const route = z.string().regex(/^\/(?!\/)[^\\]*$/);
const money = z.int().nonnegative();
const regionBase = { regionKey, locale };
export const regionContext = z.object({ ...regionBase, dir: z.enum(["ltr", "rtl"]), displayCurrency: currency, fx: z.number().positive() });
export const sampleDesign = z.object({
  sampleId: id, regionKeys: z.array(regionKey), title: z.string().min(1), imageRoute: route,
  status: z.enum(["draft", "approved", "withdrawn"]), source: z.string(),
  approvedBy: id.nullable(), approvedAt: time.nullable(),
});
export const copySnippet = z.object({
  snippetId: id, ...regionBase, text: z.string().min(1),
  type: z.enum(["sellingPoint", "tagline", "caption"]), backTranslationConfirmed: z.boolean(),
  status: z.enum(["draft", "approved", "withdrawn"]),
});
export const previewSnapshot = z.object({
  previewId: id, source: z.enum(["sample", "upload"]), seed: z.int(), imageRoute: route,
  disclaimerVersion: id, createdAt: time,
}).readonly();
export const moderationResult = z.object({
  uploadId: id, verdict: z.enum(["pass", "reject", "uncertain"]), reasons: z.array(z.string()), reviewedBy: id.optional(),
});
export const productCategory = z.enum(["scarf", "t-shirt", "tote"]);
const cnDestination = z.enum(["mainland", "hong-kong"]);
const shippingItem = z.object({ category: productCategory, weightKg: z.number().positive() });
export const shippingQuote = z.object({
  country: z.string().regex(/^[A-Z]{2}$/), region: regionKey, cnDestination: cnDestination.optional(),
  items: z.array(shippingItem), domesticLeg: money, internationalLeg: money, currency, total: money, quotedAt: time, expiresAt: time,
});
export const orderStatus = z.enum([
  "pending_payment", "paid", "maker_review", "in_production", "shipped", "completed", "cancelled", "refunded", "disputed",
]);
export const order = z.object({
  orderId: id, status: orderStatus, version: z.int().nonnegative(), isTest: z.boolean(),
  items: z.array(z.object({ category: productCategory, size: z.string(), quantity: z.int().positive() })),
  shipping: shippingQuote, totals: z.object({ baseUSD: money, baseCNY: money.optional() }),
  displayCurrency: currency, fx: z.number().positive(), cnDestination: cnDestination.optional(),
  promisedShipBy: time.nullable(), previewSnapshotId: id, buyerEmail: z.email(),
});
export const paymentEvent = z.object({
  orderId: id, method: z.enum(["stripe", "paypal", "crypto", "rice"]), amount: money, currency,
  providerEventId: id, signatureVerified: z.boolean(), receivedAt: time,
});
export const adminOrderAction = z.object({ orderId: id, action: id, actorId: id, expectedVersion: z.int().nonnegative() });
export const igDraft = z.object({
  draftId: id, sampleId: id, captionSnippetIds: z.array(id),
  status: z.enum(["pending", "approved", "exported", "published", "failed"]), registeredAt: time.nullable(),
});
export const task = z.object({
  id, type: id, status: z.enum(["pending", "running", "succeeded", "failed"]), attempts: z.int().nonnegative(),
  lastError: z.string().max(160).nullable(), idempotencyKey: id, runAfter: time,
});
export const notification = z.object({
  kind: id, severity: z.enum(["info", "warning", "error"]), orderId: id.optional(),
  taskId: id.optional(), summary: z.string().max(160),
});
export type RegionKey = z.infer<typeof regionKey>;
export type Locale = z.infer<typeof locale>;
export type RegionContext = Readonly<z.infer<typeof regionContext>>;
export type SampleDesign = z.infer<typeof sampleDesign>;
export type CopySnippet = z.infer<typeof copySnippet>;
export type PreviewSnapshot = z.infer<typeof previewSnapshot>;
export type ModerationResult = z.infer<typeof moderationResult>;
export type ShippingQuote = z.infer<typeof shippingQuote>;
export type Order = z.infer<typeof order>;
export type PaymentEvent = z.infer<typeof paymentEvent>;
export type AdminOrderAction = z.infer<typeof adminOrderAction>;
export type IgDraft = z.infer<typeof igDraft>;
export type Task = z.infer<typeof task>;
export type Notification = z.infer<typeof notification>;

export type SampleReader = (region: RegionKey) => Promise<readonly SampleDesign[]>;
export type CopyReader = (region: RegionKey, language: Locale) => Promise<readonly CopySnippet[]>;
export type ProductMetadataReader = (slug: string, region: RegionKey) => Promise<{ title: string; description: string } | null>;
