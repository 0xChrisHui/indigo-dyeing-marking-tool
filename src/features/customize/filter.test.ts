import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { renderIndigo, workingImage } from "./filter";

describe("indigo preview renderer", () => {
  it("uses deterministic seed-dependent color treatment", async () => {
    const input = await sharp({ create: { width: 96, height: 70, channels: 3, background: "#96909b" } }).png().toBuffer();
    const first = await renderIndigo(input, 1234);
    expect(await renderIndigo(input, 1234)).toEqual(first);
    expect(await renderIndigo(input, 9876)).not.toEqual(first);
  });

  it("bounds the working copy and verifies the claimed format", async () => {
    const input = await sharp({ create: { width: 5000, height: 90, channels: 4, background: "#c3c7c880" } }).png().toBuffer();
    const work = await workingImage(input, "image/png");
    const { width, height, format, hasAlpha } = await sharp(work).metadata();
    expect({ width, height, format, hasAlpha }).toEqual({ width: 4000, height: 72, format: "jpeg", hasAlpha: false });
    await expect(workingImage(input, "image/jpeg")).rejects.toThrow("Unsupported image format.");
  });
});
