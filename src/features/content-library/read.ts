import type { CopyReader, CopySnippet, SampleReader } from "@/lib/contracts";
import { regionKey } from "@/lib/contracts";

const copy: Omit<CopySnippet, "regionKey"> = {
  snippetId: "example-indigo-caption", locale: "en", text: "Example · Hand-dyed indigo textile.",
  status: "approved", type: "caption", backTranslationConfirmed: true,
};

export const readApprovedSamples: SampleReader = async (region) => [{
  sampleId: "fixture-rings", regionKeys: [...regionKey.options], title: region === "cn" ? "示例 · 蓝染圆纹" : "Example · Indigo rings",
  imageRoute: "/fixtures/content-library/rings-sample.jpg", status: "approved", source: "fixture",
  approvedBy: "fixture-admin", approvedAt: "2026-01-05T00:00:00Z",
}];

export const readApprovedCopy: CopyReader = async (region) => [{ ...copy, regionKey: region }];
