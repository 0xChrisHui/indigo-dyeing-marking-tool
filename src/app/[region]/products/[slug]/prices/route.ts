import { readProduct } from "@/features/storefront/catalog";
import { storefrontContext } from "@/features/storefront/context";

export async function GET(_request: Request, { params }: { params: Promise<{ region: string; slug: string }> }) {
  const { region, slug } = await params;
  const product = await readProduct(slug, await storefrontContext(region));
  if (!product) return Response.json({ code: "product_not_found" }, { status: 404 });
  return Response.json(product.prices, { headers: { "Cache-Control": "no-store" } });
}
