import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { regionKey } from "@/lib/contracts";
import { getRegionContext, languageCookie, regionCookie } from "@/lib/routing";
import { Navigation } from "@/features/foundation/navigation";

export default async function RegionLayout({ children, params }: { children: ReactNode; params: Promise<{ region: string }> }) {
  const key = regionKey.safeParse((await params).region);
  if (!key.success) notFound();
  const preferences = await cookies();
  const language = preferences.get(regionCookie)?.value === key.data ? preferences.get(languageCookie)?.value : undefined;
  const context = getRegionContext(key.data, language);
  return <><Navigation context={context} /><main>{children}</main></>;
}
