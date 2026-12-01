import { clientIp } from "@/lib/routing";
import { serveFixtureImage, serveSampleImage } from "@/features/content-library/media";
import { sampleId } from "@/features/content-library/model";
import { sampleMedia } from "@/features/content-library/samples";
import { libraryRun, notFoundResponse, samplePrefix } from "@/features/content-library/scope";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = sampleId.safeParse((await params).id);
  if (!id.success) return notFoundResponse();
  if (!process.env.DATABASE_URL) return id.data === "fixture-rings" ? serveFixtureImage() : notFoundResponse();
  const sample = await sampleMedia(id.data, samplePrefix(await libraryRun(request)));
  return sample ? serveSampleImage(sample, clientIp(request.headers)) : notFoundResponse();
}
