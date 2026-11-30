import { providerId } from "@/features/rice-points/model";
import { intentByProvider, reconcile } from "@/features/rice-points/store";
import { statusPage } from "@/features/rice-points/status-page";
import { available, currentSession } from "@/features/checkout/session";
import { orderForPayment } from "@/features/checkout";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";

export async function GET(request: Request) {
  if (!available()) return statusPage("error", 404);
  const values = new URL(request.url).searchParams.getAll("rice_order_id");
  const id = values.length === 1 ? providerId.safeParse(values[0]).data : undefined;
  if (!id) return statusPage("error", 422);
  const intent = await intentByProvider(id);
  if (!intent) return statusPage("error", 404);
  if (!await rateLimit("rice-return", clientIp(request.headers) + ":" + intent.id, 20)) return statusPage("error", 429);
  const status = await reconcile(intent.id);
  if (status === "succeeded" || status === "pending") return statusPage(status, 200);
  if (status === "duplicate_payment" || status === "payment_after_cancellation") return statusPage("refund", 200);
  if (status === "expired" || status === "canceled") {
    const order = await orderForPayment(intent.order_id, await currentSession(request));
    return statusPage(status, 200, order?.status === "pending_payment" ? order.orderId : undefined);
  }
  return statusPage("error", status === "unavailable" ? 502 : 422);
}
