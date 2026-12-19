import type { Metadata } from "next";
import { getLandingCopy } from "../../../config/site";
import type { Locale } from "@/lib/contracts";
import arabic from "@/features/foundation/messages/ar.json";
import english from "@/features/foundation/messages/en.json";
import spanish from "@/features/foundation/messages/es.json";
import simplified from "@/features/foundation/messages/zh.json";
import traditional from "@/features/foundation/messages/zh-Hant.json";
import { storefrontRegion } from "./presentation";
import { regionAlternates } from "./seo";

const site = { ar: arabic, en: english, es: spanish, zh: simplified, "zh-Hant": traditional };

type Titled = "collection" | "contact" | "terms" | "privacy" | "returns" | "report";
// `alternatesPath` is set only for pages that already publish hreflang alternates.
type Page = { alternatesPath?: string; title: Titled | { text: string }; description?: "description" | "responseTime" | "review" | "reportHelp" };

// The home page reads the foundation's own site name and tagline in the page language.
export async function homeMetadata(region: string): Promise<Metadata> {
  const { context } = await storefrontRegion(region);
  const { title, description } = getLandingCopy(context.regionKey) ?? site[context.locale as Locale];
  return { title, description, alternates: regionAlternates() };
}

// Other pages describe the storefront copy the visitor actually sees, so title and description stay in the copy
// language (Spanish and Arabic fall back to English) and the title ends with the site name in that language.
export async function pageMetadata(region: string, { alternatesPath, title, description = "description" }: Page): Promise<Metadata> {
  const { context, t, language } = await storefrontRegion(region);
  const name = typeof title === "string" ? t(title) : title.text;
  const merchant = getLandingCopy(context.regionKey)?.title ?? site[language].title;
  return {
    title: `${name} · ${merchant}`,
    description: t(description),
    ...(alternatesPath === undefined ? {} : { alternates: regionAlternates(alternatesPath) }),
  };
}
