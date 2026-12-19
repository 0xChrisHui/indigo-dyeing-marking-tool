import type { MetadataRoute } from "next";
import { siteOrigin } from "@/features/seo-geo/metadata";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", disallow: "/" },
    sitemap: siteOrigin() + "/sitemap.xml",
  };
}
