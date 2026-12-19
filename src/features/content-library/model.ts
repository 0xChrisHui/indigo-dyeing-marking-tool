import { z } from "zod";
import { copySnippet, locale, regionKey, sampleDesign } from "@/lib/contracts";

export const sampleId = z.string().regex(/^(?:fixture-rings|(?:e2e-[0-9a-f-]{36}--)?[0-9a-f-]{36})$/);
export const fixtureImage = "/fixtures/content-library/rings-sample.jpg";
export const imageRoute = (id: string) => "/api/library/samples/" + id + "/image";
export const sampleChanges = z.enum(["approve", "withdraw"]);
export const sampleInput = z.strictObject({
  title: z.string().trim().min(1).max(150),
  topic: z.string().trim().min(1).max(80),
  region: regionKey,
  uploadId: z.uuid(),
});
export const generationInput = z.strictObject({
  prompt: z.string().trim().min(1).max(2000),
  topic: sampleInput.shape.topic.default("general"),
  region: regionKey,
});
export const copyInput = z.strictObject({
  region: regionKey, locale, text: z.string().trim().min(1).max(2000),
  type: copySnippet.shape.type, source: z.string().trim().min(1).max(300),
  backTranslation: z.string().trim().min(1).max(2000).optional(),
});
export const termInput = z.strictObject({
  term: z.string().trim().min(1).max(100), region: regionKey.nullable(),
});
export const reviewCopy = z.enum(["confirm", "publish", "withdraw"]);
export const needsBackTranslation = (language: string) => language === "es" || language === "ar";
export const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();

export function isBanned(text: string, terms: readonly string[]) {
  const input = normalize(text);
  return terms.some((term) => {
    const normalized = normalize(term);
    return normalized.length > 0 && input.includes(normalized);
  });
}

export function weekStart(date: Date) {
  const start = new Date(date);
  start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  return start.toISOString().slice(0, 10);
}

export function nextSampleStatus(status: z.infer<typeof sampleDesign.shape.status>, change: z.infer<typeof sampleChanges>) {
  if (status === "draft" && change === "approve") return "approved";
  if (status === "approved" && change === "withdraw") return "withdrawn";
  return null;
}
