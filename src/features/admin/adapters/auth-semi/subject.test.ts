import { describe, expect, it } from "vitest";
import { normalizeSubject } from "./subject";

describe("Semi subject", () => {
  it("accepts a string or a safe integer and returns its string form", () => {
    expect(normalizeSubject("abc-123")).toBe("abc-123");
    expect(normalizeSubject("  padded  ")).toBe("padded");
    expect(normalizeSubject(1234567)).toBe("1234567");
    expect(normalizeSubject(0)).toBe("0");
  });

  it("rejects missing, empty, unsafe, fractional and non-scalar values", () => {
    for (const value of [undefined, null, "", "   ", 1.5, 2 ** 53, Number.NaN, true, {}, [], "line\nbreak"]) {
      expect(normalizeSubject(value)).toBeNull();
    }
  });
});
