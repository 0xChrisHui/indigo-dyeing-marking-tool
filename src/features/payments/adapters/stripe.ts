import "server-only";
import Stripe from "stripe";
import type { Adapters, Intent } from "@/lib/adapters/types";
import { regionKey, type RegionKey } from "@/lib/contracts";
import { trackExternalCall } from "@/lib/adapters/resolver";

type IntentInput = Parameters<Adapters["payments-intl"]["createIntent"]>[0];
type SandboxIntent = Intent & {
  checkoutUrl: string | null;
  reservationId: string | null;
  orderId: string | null;
  amount: number | null;
  currency: string | null;
};

function client() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key?.startsWith("sk_test_") || process.env.TARGET_KIND !== "manual-test") {
    throw new Error("Configure Stripe sandbox.");
  }
  return new Stripe(key, { timeout: 8_000, maxNetworkRetries: 0 });
}

function intent(session: Stripe.Checkout.Session): SandboxIntent {
  if (session.livemode || session.mode !== "payment" || !session.id.startsWith("cs_test_")) throw new Error("Expected a test Checkout session.");
  const checkoutUrl = session.url && new URL(session.url);
  if (checkoutUrl && (checkoutUrl.origin !== "https://checkout.stripe.com" || checkoutUrl.username || checkoutUrl.password)) {
    throw new Error("Unexpected Checkout destination.");
  }
  return {
    id: session.id,
    status: session.payment_status === "paid" ? "paid" : session.status === "expired" ? "expired" : "pending",
    checkoutUrl: checkoutUrl ? checkoutUrl.href : null,
    reservationId: session.metadata?.reservationId ?? null,
    orderId: session.client_reference_id,
    amount: session.amount_total,
    currency: session.currency?.toUpperCase() ?? null,
  };
}

export const stripeSandbox = {
  async createIntent(input: IntentInput & { region?: RegionKey; reservationId?: string }): Promise<SandboxIntent> {
    const hostname = process.env.VERCEL_URL;
    const reservationId = input.reservationId;
    if (!reservationId) throw new Error("Reserve the local attempt before creating checkout.");
    if (!hostname || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.vercel\.app$/.test(hostname)) {
      throw new Error("Stripe Checkout requires the manual test deployment hostname.");
    }
    const region = regionKey.safeParse(input.region).data ?? (input.currency === "CNY" ? "cn" : "global");
    const returnUrl = new URL("/" + region + "/pay", "https://" + hostname);
    returnUrl.searchParams.set("orderId", input.orderId);
    const session = await trackExternalCall(() => client().checkout.sessions.create({
      mode: "payment",
      allowed_payment_method_types: ["card"],
      adaptive_pricing: { enabled: false },
      client_reference_id: input.orderId,
      metadata: { reservationId },
      success_url: returnUrl.href,
      cancel_url: returnUrl.href,
      line_items: [{ quantity: 1, price_data: {
        currency: input.currency.toLowerCase(), unit_amount: input.amount, product_data: { name: "Indigo test order" },
      } }],
    }, { idempotencyKey: input.idempotencyKey }));
    return intent(session);
  },
  async lookupIntent(id: string): Promise<SandboxIntent> {
    return intent(await trackExternalCall(() => client().checkout.sessions.retrieve(id)));
  },
} satisfies Adapters["payments-intl"];
