import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { renderPreview } from "./render-preview";

describe("renderPreview", () => {
  it("renders identical PNG bytes for identical input and seed", async () => {
    const input = await readFile("e2e/fixtures/08-wave-mark-alpha.png");
    const preview = await renderPreview(input, 42);
    expect(await renderPreview(input, 42)).toEqual(preview);
    expect((await renderPreview(input, 43)).equals(preview)).toBe(false);
    expect(await sharp(preview).metadata()).toMatchObject({
      format: "png", width: 608, height: 608, hasAlpha: false,
    });
  });

  it("bounds a wide input and removes its EXIF metadata", async () => {
    const input = await sharp({
      create: { width: 4_800, height: 1_200, channels: 3, background: "#73adc1" },
    }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const preview = await renderPreview(input, 42);
    const metadata = await sharp(preview).metadata();
    expect(metadata).toMatchObject({ width: 240, height: 960 });
    expect(metadata.exif).toBeUndefined();
  });

  it("rejects input outside the allowed formats", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>');
    await expect(renderPreview(svg, 42)).rejects.toThrow("Unsupported preview image format.");
  });
});
