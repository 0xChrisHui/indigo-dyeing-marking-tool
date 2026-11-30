import { describe, expect, it } from "vitest";
import { canExport, draftStatus } from "./model";

describe("Instagram draft export", () => {
  it.each(draftStatus.options)("permits downloads from approved or already exported drafts (%s)", (status) => {
    expect(canExport(status)).toBe(status === "approved" || status === "exported");
  });
});
