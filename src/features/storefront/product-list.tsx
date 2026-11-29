import Link from "next/link";
import type { RegionKey } from "@/lib/contracts";
import { products } from "./catalog";
import { storefrontRegion } from "./presentation";

export async function ProductList({ region }: { region: RegionKey }) {
  const { t, language } = await storefrontRegion(region);
  return (
    <ul lang={language} className="grid gap-4 sm:grid-cols-3">
      {products.map((product) => (
        <li key={product.slug} className="card rounded-md">
          <Link className="inline-block py-2 text-xl font-medium underline" href={`/${region}/products/${product.slug}`}>{t(product.name)}</Link>
          <p className="text-muted-foreground">{t("concept")}</p>
        </li>
      ))}
    </ul>
  );
}
