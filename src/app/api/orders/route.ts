import { invalid, limited, missing, privateJson, readJson, sameSite } from "@/features/customize/http";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";
import { orderInput } from "@/features/checkout/input";
import { placeOrder } from "@/features/checkout/orders";
import { available, currentSession } from "@/features/checkout/session";

export async function POST(request: Request) {
  if (!available() || !sameSite(request)) return missing();
  const session = await currentSession(request);
  if (!session.owner || (session.synthetic && !session.run)) return missing();
  if (!await rateLimit("checkout-place", session.run?.runId ?? clientIp(request.headers), 30)) return limited();
  const input = orderInput.safeParse(await readJson(request, 8192));
  if (!input.success) return invalid();
  const result = await placeOrder({ ...session, owner: session.owner }, input.data);
  return "order" in result ? privateJson(result.order, result.status) : privateJson({ code: result.code }, 422);
}
