import { invalid, limited, missing, privateJson, readJson, sameSite } from "@/features/customize/http";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";
import { orderInput } from "@/features/checkout/input";
import { findCartOrder, placeOrder } from "@/features/checkout/orders";
import { available, currentSession } from "@/features/checkout/session";

export async function GET(request: Request) {
  if (!available() || !sameSite(request)) return missing();
  const session = await currentSession(request);
  if (!session.owner || (session.synthetic && !session.run)) return missing();
  const cartId = orderInput.shape.cartId.safeParse(new URL(request.url).searchParams.get("cartId"));
  if (!cartId.success) return invalid();
  if (!await rateLimit("checkout-recover", session.owner, 60)) return limited();
  const order = await findCartOrder({ ...session, owner: session.owner }, cartId.data).catch(() => undefined);
  if (order === undefined) return privateJson({ code: "order_unavailable" }, 503);
  return order ? privateJson(order) : missing();
}

export async function POST(request: Request) {
  if (!available() || !sameSite(request)) return missing();
  const session = await currentSession(request);
  if (!session.owner || (session.synthetic && !session.run)) return missing();
  if (!await rateLimit("checkout-place", session.run?.runId ?? clientIp(request.headers), 30)) return limited();
  const input = orderInput.safeParse(await readJson(request, 8192));
  if (!input.success) return invalid();
  // Never let a database error reach the framework log: its context can repeat the buyer's address and email.
  const result = await placeOrder({ ...session, owner: session.owner }, input.data).catch(() => undefined);
  if (!result) return privateJson({ code: "order_unavailable" }, 503);
  return "order" in result ? privateJson(result.order, result.status) : privateJson({ code: result.code }, 422);
}
