import { createHash } from "node:crypto";
import sharp from "sharp";

const maxInputPixels = 40_000_000;
const maxPreviewEdge = 960;

const indigo = [18, 39, 78] as const;
const undyedCotton = [243, 237, 221] as const;

export async function renderPreview(input: Buffer, seed: number): Promise<Buffer> {
  if (!Number.isSafeInteger(seed)) throw new RangeError("Invalid preview seed.");

  const image = sharp(input, { limitInputPixels: maxInputPixels });
  const { format } = await image.metadata();
  if (format !== "jpeg" && format !== "png" && format !== "webp") {
    throw new Error("Unsupported preview image format.");
  }

  const { data: tones, info: { width, height } } = await image
    .autoOrient()
    .resize({ width: maxPreviewEdge, height: maxPreviewEdge, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb")
    .flatten({ background: "#ffffff" })
    .toColourspace("b-w")
    .raw()
    .toBuffer({ resolveWithObject: true });

  const phases = createHash("sha256").update(String(seed)).digest();
  const originX = 0.25 + phases.readUInt16BE(0) / 131_070;
  const originY = 0.25 + phases.readUInt16BE(2) / 131_070;
  const angle = (phases.readUInt16BE(4) / 65_535) * Math.PI;
  const scale = Math.max(width, height);
  const pixels = Buffer.alloc(width * height * 3);

  for (let row = 0; row < height; row++) {
    const y = (row - height * originY) / scale;
    for (let column = 0; column < width; column++) {
      const x = (column - width * originX) / scale;
      const index = row * width + column;
      const radius = Math.hypot(x, y);
      const ripple = Math.sin(Math.atan2(y, x) * 7 + angle) * 0.55;
      const resist = Math.pow((1 + Math.cos(radius * 83 + ripple)) / 2, 7);
      const weave = ((row % 3 === 0 ? 1 : 0) + (column % 4 === 0 ? 1 : 0)) * 0.016;
      // Reserve enough tonal range for the source design to remain legible through the dye.
      const tone = ((tones[index] ?? 0) / 255) ** 0.85;
      const lightness = Math.min(1, 0.06 + tone * 0.73 + resist * 0.18 + weave);
      const offset = index * 3;
      pixels[offset] = Math.round(indigo[0] + (undyedCotton[0] - indigo[0]) * lightness);
      pixels[offset + 1] = Math.round(indigo[1] + (undyedCotton[1] - indigo[1]) * lightness);
      pixels[offset + 2] = Math.round(indigo[2] + (undyedCotton[2] - indigo[2]) * lightness);
    }
  }

  return sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer();
}
