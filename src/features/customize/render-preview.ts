import sharp from "sharp";

const imageFormats = ["jpeg", "png", "webp"] as const;
const maxBytes = 15 * 1024 * 1024;
const maxPixels = 40_000_000;
const previewEdge = 1200;

export async function renderPreview(input: Buffer, seed: number): Promise<Buffer> {
  if (input.length === 0 || input.length > maxBytes) throw new Error("Image size is outside the preview limit.");
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) throw new Error("Expected an unsigned 32-bit preview seed.");

  const image = sharp(input, { limitInputPixels: maxPixels, failOn: "error" });
  const metadata = await image.metadata();
  if (!imageFormats.some((format) => format === metadata.format) || (metadata.pages ?? 1) > 1) {
    throw new Error("Use a still JPEG, PNG or WebP image.");
  }

  const { data, info: { width, height } } = await image
    .autoOrient()
    .resize({ width: previewEdge, height: previewEdge, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb")
    .flatten({ background: "#f7f4ea" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let randomState = seed || 0x6d2b79f5;
  function random() {
    randomState ^= randomState << 13;
    randomState ^= randomState >>> 17;
    randomState ^= randomState << 5;
    return (randomState >>> 0) / 0x1_0000_0000;
  }

  const phase = random() * 2 * Math.PI;
  const longEdge = Math.max(width, height);
  const cloth = [246, 241, 222];
  const indigo = [17, 44, 87];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 3;
      const luminance = (0.2126 * data[index]! + 0.7152 * data[index + 1]! + 0.0722 * data[index + 2]!) / 255;
      const u = x / longEdge;
      const v = y / longEdge;
      const fold = (u + v * 0.48) * 29 + 1.8 * Math.sin(v * 12 + phase) + phase;
      const resist = Math.pow((1 + Math.sin(fold)) / 2, 8) * 0.24;
      const grain = (random() - 0.5) * 0.084 + ((x + y) % 2) * 0.018;
      const dye = Math.max(0, Math.min(1, 0.14 + Math.pow(1 - luminance, 0.75) * 0.88 - resist + grain));
      for (let channel = 0; channel < 3; channel++) {
        data[index + channel] = Math.round(cloth[channel]! * (1 - dye) + indigo[channel]! * dye);
      }
    }
  }

  return sharp(data, { raw: { width, height, channels: 3 } }).webp({ quality: 86 }).toBuffer();
}
