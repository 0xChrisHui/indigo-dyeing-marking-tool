import "server-only";
import { cookies } from "next/headers";
import { createElement } from "react";
import { z } from "zod";
import { readBuyerOrder } from "@/features/checkout/orders";
import { available, currentSession } from "@/features/checkout/session";
import { getRegionContext, languageCookie, regionCookie } from "@/lib/routing";
import { hasOpenIntent } from "./store";

export async function RiceReturnNotice({ region, orderId }: { region: string; orderId: string }) {
  if (region !== "cn" || !z.uuid().safeParse(orderId).success || !available()) return null;
  const order = await readBuyerOrder(orderId, await currentSession());
  if (order?.region !== "cn" || !await hasOpenIntent(orderId)) return null;

  const preferences = await cookies();
  const language = preferences.get(regionCookie)?.value === region ? preferences.get(languageCookie)?.value : undefined;
  const { locale } = getRegionContext(region, language);
  const { default: messages } = await import("./messages/" + locale + ".json");
  return createElement("p", null, messages.returnHint);
}
