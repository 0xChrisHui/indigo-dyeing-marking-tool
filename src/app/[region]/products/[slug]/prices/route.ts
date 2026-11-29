import { productPrices } from "@/features/storefront/catalog";
import { getRegionContext } from "@/lib/regions";

export async function GET(_request: Request, { params }: { params: Promise<{ region: string; slug: string }> }) {
  const { region, slug } = await params;
  if (region !== "cn") return new Response(null, { status: 404 });
  const prices = await productPrices(slug, getRegionContext(region));
  if (!prices) return new Response(null, { status: 404 });
  return Response.json(prices, { headers: { "Cache-Control": "no-store" } });
}
