import { z } from "zod";
import { limited, missing, privateJson, readJson, sameSite } from "@/features/customize/http";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";
import { lookupToken } from "@/features/checkout/input";
import { redeemLookup } from "@/features/checkout/lookup";
import { available, grantOrderAccess } from "@/features/checkout/session";

export async function POST(request: Request) {
  if (!available() || !sameSite(request)) return missing();
  if (!await rateLimit("checkout-lookup", clientIp(request.headers), 60)) return limited();
  const input = z.strictObject({ token: lookupToken }).safeParse(await readJson(request));
  if (!input.success) return missing();
  const order = await redeemLookup(input.data.token);
  if (!order) return missing();
  await grantOrderAccess(order.id);
  return privateJson(order);
}
