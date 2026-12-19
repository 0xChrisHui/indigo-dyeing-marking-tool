import "server-only";
import type { CopyReader, CopySnippet, SampleReader } from "@/lib/contracts";
import { listApprovedCopy } from "./copy";
import { approvedSamples, fixtureSample } from "./samples";
import { libraryRun, samplePrefix } from "./scope";

const exampleCopy: Omit<CopySnippet, "regionKey"> = {
  snippetId: "example-indigo-caption", locale: "en", text: "Example · Hand-dyed indigo textile.",
  status: "approved", type: "caption", backTranslationConfirmed: true,
};

export const readApprovedSamples: SampleReader = async (region) => {
  if (!process.env.DATABASE_URL) return [fixtureSample(region)];
  return approvedSamples(region, samplePrefix(await libraryRun()));
};

export const readApprovedCopy: CopyReader = async (region, language) => {
  if (process.env.DATABASE_URL) {
    const copy = await listApprovedCopy(region, language, await libraryRun());
    if (copy.length) return copy;
  }
  return [{ ...exampleCopy, regionKey: region }];
};
