import { describe, expect, it } from "vitest";
import { canExport, draftStatus } from "./model";

describe("Instagram draft export", () => {
  it.each(draftStatus.options)("permits %s only when approved", (status) => {
    expect(canExport(status)).toBe(status === "approved");
  });
});
