import { z } from "zod";
import { igDraft, locale, regionKey } from "@/lib/contracts";

export const generationType = "instagram.generate";
export const generationFault = "instagram_fixture_generation_failure";
export const fixedClock = "2026-01-05T00:00:00.000Z";
export const fixtureSampleId = "fixture-rings";
export const fixtureCaption = "Example · Hand-dyed indigo textile.\n\n#IndigoDyeing #TextileArt";
export const draftStatus = igDraft.shape.status;

export const draftRow = z.object({
  id: z.uuid(),
  status: draftStatus,
  caption: z.string(),
  captionLanguage: locale,
  sampleId: igDraft.shape.sampleId,
  region: regionKey,
  week: z.iso.date(),
  imageAvailable: z.boolean(),
  ready: z.boolean(),
});
export type Draft = z.infer<typeof draftRow>;

export function canExport(status: Draft["status"]) {
  return status === "approved" || status === "exported";
}
