import { z } from "zod";
import { currentSession, orderForPayment } from "@/features/checkout";
import { available } from "@/features/checkout/session";
import { quote, riceJson } from "@/features/rice-points/store";

export async function GET(request: Request) {
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get("orderId")).data;
  if (!id) return riceJson({ code: "invalid_input" }, 400);
  if (!available() || !await orderForPayment(id, await currentSession(request))) return riceJson({ code: "not_found" }, 404);
  return quote(id);
}
