import sharp from "sharp";
import { expect, test } from "vitest";
import { renderPreview } from "./render-preview";

test("rendering is byte-identical for the same image and seed", async () => {
  const input = await sharp({
    create: { width: 48, height: 32, channels: 3, background: "#336699" },
  }).png().toBuffer();
  const first = await renderPreview(input, 17);
  expect(await renderPreview(input, 17)).toEqual(first);
  expect(await renderPreview(input, 18)).not.toEqual(first);
});

test("a long transparent input is bounded and renders as opaque WebP", async () => {
  const input = await sharp({
    create: { width: 4100, height: 410, channels: 4, background: "#00000000" },
  }).png().toBuffer();
  const preview = await renderPreview(input, 0);
  const image = sharp(preview);
  expect(await image.metadata()).toMatchObject({ format: "webp", width: 1200, height: 120, hasAlpha: false });
  expect((await image.stats()).channels[0]?.mean).toBeGreaterThan(200);
});

test("camera orientation is applied before sizing", async () => {
  const input = await sharp({
    create: { width: 48, height: 32, channels: 3, background: "#998877" },
  }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const preview = await renderPreview(input, 17);
  expect(await sharp(preview).metadata()).toMatchObject({ width: 32, height: 48 });
});

test("oversize, unsupported and unreadable input fail before a preview is returned", async () => {
  const gif = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#112233" },
  }).gif().toBuffer();
  await expect(renderPreview(gif, 17)).rejects.toThrow("Use a still JPEG, PNG or WebP image.");
  await expect(renderPreview(Buffer.alloc(15 * 1024 * 1024 + 1), 17)).rejects.toThrow("Image size");
  await expect(renderPreview(Buffer.from("invalid image"), 17)).rejects.toThrow();
});
