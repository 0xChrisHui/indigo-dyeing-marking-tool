import { describe, expect, it } from "vitest";
import { isBanned, nextSampleStatus, weekStart } from "./model";

describe("sample review", () => {
  it.each([
    ["draft", "approve", "approved"],
    ["draft", "withdraw", null],
    ["approved", "approve", null],
    ["approved", "withdraw", "withdrawn"],
    ["withdrawn", "approve", null],
    ["withdrawn", "withdraw", null],
  ] as const)("%s with %s leads to %s", (status, action, result) => {
    expect(nextSampleStatus(status, action)).toBe(result);
  });
});

describe("generation input", () => {
  it("checks embedded terms after case, width and whitespace normalization", () => {
    expect(isBanned("Abstract ＢＡＮＮＥＤ\nword pattern", ["Banned word"])).toBe(true);
    expect(isBanned("Abstract rings", ["Banned word"])).toBe(false);
  });

  it("uses Mondays in UTC even at month and year boundaries", () => {
    expect(weekStart(new Date("2026-01-04T23:59:59Z"))).toBe("2025-12-29");
    expect(weekStart(new Date("2026-01-05T00:00:00Z"))).toBe("2026-01-05");
  });
});
