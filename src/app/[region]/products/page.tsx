import Link from "next/link";
import { listProducts } from "@/features/storefront/catalog";
import { storefrontContext } from "@/features/storefront/context";
import { storefrontCopy } from "@/features/storefront/copy";
import { PolicyLinks } from "@/features/storefront/legal";
import { exampleCategory } from "@/features/storefront/metadata";

export default async function ProductsPage({ params }: { params: Promise<{ region: string }> }) {
  const context = await storefrontContext((await params).region);
  const [copy, products] = await Promise.all([storefrontCopy(context.locale), listProducts()]);
  return (
    <div className="grid gap-8">
      <div>
        <h1>{copy.catalog}</h1>
        {products.length === 0 && <p>{copy.emptyCatalog}</p>}
      </div>
      {products.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => (
            <li key={product.slug} className="card rounded-lg">
              <Link className="block text-xl font-semibold underline" href={`/${context.regionKey}/products/${product.slug}`}>
                {exampleCategory(product.slug) ? copy.categories[product.category] : product.title}
              </Link>
              <p className="mbs-2 text-muted-foreground">{copy.concept}</p>
            </li>
          ))}
        </ul>
      )}
      <PolicyLinks context={context} />
    </div>
  );
}
