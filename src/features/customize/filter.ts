import sharp from "sharp";

const pixelLimit = 48_000_000;

export async function workingImage(input: Buffer, declaredType: string) {
  const image = sharp(input, { limitInputPixels: pixelLimit, failOn: "error" });
  const metadata = await image.metadata();
  if ("image/" + metadata.format !== declaredType || (metadata.pages ?? 1) !== 1) {
    throw new Error("Unsupported image format.");
  }
  return image.autoOrient().resize(4000, 4000, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#f6f0dd" }).jpeg({ quality: 87 }).toBuffer();
}

export async function renderIndigo(input: Buffer, seed: number) {
  const { data, info: { width, height } } = await sharp(input, { limitInputPixels: pixelLimit })
    .autoOrient().resize(1200, 1200, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#f6f0dd" }).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const phase = (seed >>> 0) / 0x100000000 * Math.PI * 2;
  const horizontalWeave = Float64Array.from({ length: width }, (_, x) => Math.sin(x * 1.57));
  let pixel = 0;
  for (let y = 0; y < height; y++) {
    const fold = Math.sin(y / 38);
    const verticalDrift = Math.sin(y / 24 - phase);
    const verticalWeave = Math.sin(y * 1.83);
    for (let x = 0; x < width; x++, pixel += 3) {
      const light = (0.2126 * (data[pixel] ?? 0) + 0.7152 * (data[pixel + 1] ?? 0) + 0.0722 * (data[pixel + 2] ?? 0)) / 255;
      const drift = Math.sin(x / 13 + fold + phase) * verticalDrift;
      const weave = (horizontalWeave[x] ?? 0) * verticalWeave;
      const resist = Math.max(0, Math.sin(x / 34 + y / 41 + drift + phase) - 0.88) * 0.34;
      const mix = Math.max(0, Math.min(1, (light - 0.08) * 1.11 + drift * 0.10 + weave * 0.036 + resist));
      data[pixel] = Math.round(18 + 230 * mix);
      data[pixel + 1] = Math.round(37 + 205 * mix);
      data[pixel + 2] = Math.round(70 + 151 * mix);
    }
  }
  return sharp(data, { raw: { width, height, channels: 3 } }).jpeg({ quality: 86 }).toBuffer();
}
