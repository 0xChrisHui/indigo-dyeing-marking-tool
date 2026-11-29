import "server-only";
import { zipStored } from "@/lib/zip";
import sharp from "sharp";
import { sampleMedia } from "@/features/content-library/samples";
import { serveSampleImage } from "@/features/content-library/media";

export async function draftImage(sampleId: string, subject: string) {
  const sample = await sampleMedia(sampleId, null);
  if (!sample) return new Response(null, { status: 404 });
  return serveSampleImage(sample, subject);
}

const maxPackBytes = 4 * 1024 * 1024;

export async function draftPack(image: Response, caption: string) {
  if (!image.ok) return undefined;
  const bytes = Buffer.from(await image.arrayBuffer());
  const jpeg = await sharp(bytes, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(1920, 1920, { fit: "inside", withoutEnlargement: true })
    .jpeg()
    .toBuffer();
  const archive = zipStored([
    { name: "image.jpg", bytes: jpeg },
    { name: "caption.txt", bytes: Buffer.from(caption + "\n") },
  ]);
  return archive.byteLength <= maxPackBytes ? archive : undefined;
}
