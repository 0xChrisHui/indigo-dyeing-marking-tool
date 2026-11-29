import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { regionKey, type RegionKey } from "@/lib/contracts";
import { getRegionContext, languageCookie, regionCookie } from "@/lib/routing";
import { indexedInfoRegions, regionalAlternates, siteOrigin } from "@/features/seo-geo/metadata";
import english from "@/features/seo-geo/messages/en.json";
import simplified from "@/features/seo-geo/messages/zh.json";
import traditional from "@/features/seo-geo/messages/zh-Hant.json";

type Props = { params: Promise<{ region: string }> };

function resolveRegion(value: string): RegionKey {
  const result = regionKey.safeParse(value);
  if (!result.success) notFound();
  return result.data;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const region = resolveRegion((await params).region);
  const copy = region === "cn" ? simplified : english;
  const origin = siteOrigin();
  if (!indexedInfoRegions.includes(region)) {
    return { title: copy.aboutTitle, description: copy.aboutDescription };
  }

  return {
    title: copy.aboutTitle,
    description: copy.aboutDescription,
    alternates: {
      canonical: origin + "/" + region + "/about",
      languages: regionalAlternates(origin, "/about", indexedInfoRegions),
    },
  };
}

export default async function AboutPage({ params }: Props) {
  const region = resolveRegion((await params).region);
  const preferences = await cookies();
  const preference = preferences.get(regionCookie)?.value === region ? preferences.get(languageCookie)?.value : undefined;
  const { locale } = getRegionContext(region, preference);
  const copy = locale === "zh" ? simplified : locale === "zh-Hant" ? traditional : english;

  return (
    <article lang={copy === english ? "en" : locale} dir="auto" className="max-w-prose grid gap-4">
      <h1>{copy.aboutTitle}</h1>
      <p>{copy.aboutDescription}</p>
      <p>{copy.aboutProcess}</p>
      <ul className="flex flex-wrap gap-x-6 gap-y-2">
        <li><Link className="underline" href={`/${region}/how-it-works`}>{copy.howItWorks}</Link></li>
        <li><Link className="underline" href={`/${region}/products`}>{copy.browseProducts}</Link></li>
      </ul>
    </article>
  );
}
