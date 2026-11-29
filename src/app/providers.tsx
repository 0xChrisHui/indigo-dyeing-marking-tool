"use client";

import { NextIntlClientProvider, type AbstractIntlMessages } from "next-intl";
import type { ReactNode } from "react";
import type { Locale } from "@/lib/contracts";

export function Providers({ children, locale, messages }: { children: ReactNode; locale: Locale; messages: AbstractIntlMessages }) {
  return <NextIntlClientProvider timeZone="UTC" locale={locale} messages={messages}>{children}</NextIntlClientProvider>;
}
