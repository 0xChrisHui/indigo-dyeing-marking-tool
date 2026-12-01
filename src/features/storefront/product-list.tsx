import Link from "next/link";
import type { RegionKey } from "@/lib/contracts";
import { productLabel, products } from "./catalog";
import { storefrontRegion } from "./presentation";
import "./showcase.css";

export async function ProductList({ region, variant = "list" }: { region: RegionKey; variant?: "list" | "tiles" }) {
  const { t, attrs } = await storefrontRegion(region);

  if (variant === "tiles") {
    return (
      <ul {...attrs} role="list" className="showcase-tiles showcase-products">
        {products.map((product) => (
          <li key={product.slug} className="showcase-product">
            <div className="grid gap-2">
              <h3 className="showcase-product-name">
                <Link className="showcase-product-link" href={`/${region}/products/${product.slug}`}>{productLabel(product.name, region, t(product.name))}</Link>
              </h3>
              <p className="text-muted-foreground">{t("concept")}</p>
            </div>
            <span aria-hidden="true" className="showcase-arrow">→</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul {...attrs} className="grid gap-4 sm:grid-cols-3">
      {products.map((product) => (
        <li key={product.slug} className="card rounded-md">
          <Link className="inline-block py-2 text-xl font-medium underline" href={`/${region}/products/${product.slug}`}>{productLabel(product.name, region, t(product.name))}</Link>
          <p className="text-muted-foreground">{t("concept")}</p>
        </li>
      ))}
    </ul>
  );
}
