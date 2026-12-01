import { after } from "next/server";
import { invalid, limited, missing, privateJson, readJson, sameSite } from "@/features/customize/http";
import { adapterMode } from "@/lib/adapters/config";
import { resolveAdapter } from "@/lib/adapters/resolver";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";
import { confirmationTemplate, type CheckoutEmail } from "@/features/checkout/adapters/sandbox";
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
  if (!("order" in result)) return privateJson({ code: result.code }, 422);
  if (result.status === 201 && !session.synthetic && !session.run && adapterMode("email", process.env) === "sandbox") {
    const { id, region } = result.order;
    const email: CheckoutEmail = {
      recipient: input.data.email,
      template: confirmationTemplate,
      idempotencyKey: confirmationTemplate + ":" + id,
      lookup: { region, orderId: id },
    };
    after(async () => {
      try {
        const adapter = await resolveAdapter("email");
        if (adapter.mode === "sandbox") await adapter.implementation.send(email);
      } catch {
        // The order and its confirmation record have already committed.
        console.warn("Order confirmation email could not be sent.");
      }
    });
  }
  return privateJson(result.order, result.status);
}
