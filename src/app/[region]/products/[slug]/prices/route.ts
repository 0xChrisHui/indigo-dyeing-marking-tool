import { regionKey } from "@/lib/contracts";
import { getRegionContext } from "@/lib/regions";
import { getProduct, productPrices } from "@/features/storefront/catalog";

export async function GET(_request: Request, { params }: { params: Promise<{ region: string; slug: string }> }) {
  const { region, slug } = await params;
  const key = regionKey.safeParse(region);
  const product = getProduct(slug);
  if (!key.success || !product) return new Response(null, { status: 404 });
  return Response.json(productPrices(product, getRegionContext(key.data)));
}
