import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { adminIdentity, testTarget } from "@/lib/access";
import { zipStored } from "@/lib/zip";
import { readApprovedCopy } from "@/features/content-library/read";

export async function GET() {
  if (!testTarget() || (await adminIdentity())?.role !== "admin") return new Response(null, { status: 404 });
  const fixture = await readFile(join(process.cwd(), "public/fixtures/content-library/rings-sample.jpg"));
  const [image, copy] = await Promise.all([
    sharp(fixture).resize({ width: 960, withoutEnlargement: true }).jpeg().toBuffer(),
    readApprovedCopy("global", "en"),
  ]);
  const archive = zipStored([
    { name: "example-indigo.jpg", bytes: image },
    { name: "captions.txt", bytes: Buffer.from(copy.map((item) => item.text).join("\n") + "\n") },
  ]);
  return new Response(archive, { headers: {
    "Cache-Control": "private, no-store", "Content-Type": "application/zip",
    "Content-Disposition": 'attachment; filename="example-indigo.zip"',
  } });
}
