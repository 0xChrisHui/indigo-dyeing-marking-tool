import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { regionKey } from "@/lib/contracts";
import { getRegionContext, languageCookie, regionCookie } from "@/lib/routing";
import { loadMessages } from "@/lib/messages";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = { title: "Indigo workshop", robots: { index: false, follow: false } };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const key = regionKey.safeParse((await headers()).get("x-indigo-region"));
  const preferences = await cookies();
  const region = key.success ? key.data : "global";
  const language = preferences.get(regionCookie)?.value === region ? preferences.get(languageCookie)?.value : undefined;
  const context = getRegionContext(region, language);
  return (
    <html lang={context.locale} dir={context.dir}>
      <body><Providers locale={context.locale} messages={await loadMessages(context.locale)}>{children}</Providers></body>
    </html>
  );
}
