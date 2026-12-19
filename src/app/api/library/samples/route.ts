import { regionKey } from "@/lib/contracts";
import { readApprovedSamples } from "@/features/content-library/read";

export async function GET(request: Request) {
  const region = regionKey.safeParse(new URL(request.url).searchParams.get("region"));
  if (!region.success) return new Response(null, { status: 400 });
  return Response.json(await readApprovedSamples(region.data), { headers: { "Cache-Control": "private, no-store" } });
}
