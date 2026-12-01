import { z } from "zod";
import { currentSession, orderForPayment } from "@/features/checkout";
import { available } from "@/features/checkout/session";
import { readBytes, readJson, sameSite } from "@/features/customize/http";
import { create, riceJson } from "@/features/rice-points/store";
import { statusPage } from "@/features/rice-points/status-page";
import { rateLimit } from "@/lib/limits";

const input = z.object({ orderId: z.uuid(), refundAcknowledged: z.boolean().optional() });

export async function POST(request: Request) {
  const form = request.headers.get("content-type")?.split(";")[0] === "application/x-www-form-urlencoded";
  // The payment page suppresses referrers, which makes a native form navigation send an opaque Origin.
  const localForm = form && request.headers.get("origin") === "null" &&
    request.headers.get("sec-fetch-site") === "same-origin" && request.headers.get("sec-fetch-mode") === "navigate";
  if (!available() || (!localForm && !sameSite(request))) return riceJson({ code: "not_found" }, 404);
  const raw = form ? new URLSearchParams((await readBytes(request, 4096))?.toString() ?? "") : null;
  const data = input.safeParse(raw ? { orderId: raw.get("orderId"), refundAcknowledged: raw.get("refundAcknowledged") === "true" }
    : await readJson(request));
  if (!data.success) return riceJson({ code: "invalid_input" }, 400);
  const { orderId, refundAcknowledged } = data.data;
  if (!await orderForPayment(orderId, await currentSession(request))) return riceJson({ code: "not_found" }, 404);
  if (refundAcknowledged && !await rateLimit("rice-create", orderId, 12)) {
    return form ? statusPage("error", 429, orderId) : riceJson({ code: "rate_limited" }, 429);
  }
  const response = refundAcknowledged ? await create(orderId) : riceJson({ code: "refund_confirmation_required" }, 422);
  if (form && response.status !== 303) return statusPage("error", response.status, orderId);
  return response;
}
