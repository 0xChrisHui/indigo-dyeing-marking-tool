import { regionKey, type RegionKey } from "@/lib/contracts";

// Language tags published for each region (plan 4.8): EU en-GB, US en-US, LATAM es, ME ar, CN zh-Hans, Global en.
export const regionLanguage: Readonly<Record<RegionKey, string>> = {
  eu: "en-GB", us: "en-US", latam: "es", me: "ar", cn: "zh-Hans", global: "en",
};

// Reciprocal alternates for the same page in every region; x-default is the Global page at the same path.
export function regionAlternates(path = "") {
  const languages: Record<string, string> = {
    ...Object.fromEntries(regionKey.options.map((region) => [regionLanguage[region], `/${region}${path}`])),
    "x-default": `/global${path}`,
  };
  return { languages };
}

export type ProductLd = Readonly<{ name: string; description: string; image: string }>;

// Product structured data without ratings or reviews (plan 4.8 forbids invented reviews).
export function productJsonLd({ name, description, image }: ProductLd) {
  return { "@context": "https://schema.org", "@type": "Product", name, description, image };
}

// JSON.stringify does not escape "<", so a value containing "</script>" could close the tag; escape it.
export function jsonLdText(data: object) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
