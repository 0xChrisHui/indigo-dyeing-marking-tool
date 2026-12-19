import { z } from "zod";
import { testAssets } from "@/lib/crypto/addresses";
import { invalid, missing, privateJson, readJson, sameSite } from "@/features/customize/http";
import { available } from "@/features/checkout/session";
import { startCard } from "@/features/payments/card";
import { createQuote, loadQuote, problem, quoteInput, submissionInput, submitCrypto } from "@/features/payments/crypto";
import { chains, uuid } from "@/features/payments/model";
import { approveRefund, paymentsAdmin, recordRefund } from "@/features/payments/refunds";
import { buyerOrder } from "@/features/payments/store";

type Context = { params: Promise<{ action: string[] }> };

export async function POST(request: Request, { params }: Context) {
  if (!available() || !sameSite(request)) return missing();
  const action = (await params).action.join("/");
  try {
    if (action === "stripe/intents" || action === "crypto/quotes") {
      const body = await readJson(request);
      const target = z.object({ orderId: uuid }).safeParse(body);
      if (!target.success) return invalid();
      const order = await buyerOrder(target.data.orderId, request);
      if (!order) return missing();
      if (action === "stripe/intents") return await startCard(order, request);
      const input = quoteInput.safeParse(body);
      return input.success ? await createQuote(order, input.data) : invalid();
    }
    if (action === "crypto/submissions") {
      const input = submissionInput.safeParse(await readJson(request));
      if (!input.success) return invalid();
      const quote = await loadQuote(input.data.quoteId);
      if (!quote) return missing();
      const order = await buyerOrder(quote.quote.order_id, request);
      return order ? await submitCrypto(order, quote, input.data) : missing();
    }

    const match = /^crypto\/refunds\/([^/]+)\/(approve|complete)$/.exec(action);
    const id = uuid.safeParse(match?.[1]).data;
    if (!id) return missing();
    const admin = await paymentsAdmin();
    if (!admin) return missing();
    if (match?.[2] === "approve") return await approveRefund(admin, id);
    const data = z.object({ hash: z.string().max(66) }).safeParse(await readJson(request));
    return data.success ? await recordRefund(admin, id, data.data.hash) : invalid();
  } catch {
    return problem("payment_unavailable", 503);
  }
}

async function assetPath({ params }: Context) {
  const path = (await params).action;
  return path.length === 3 && path[0] === "crypto" && path[1] === "assets" ? chains.safeParse(path[2]).data : undefined;
}

export async function GET(_request: Request, context: Context) {
  const chain = await assetPath(context);
  return available() && chain && await paymentsAdmin() ? privateJson(testAssets[chain]) : missing();
}

export async function PATCH(request: Request, context: Context) {
  return available() && sameSite(request) && await assetPath(context) && await paymentsAdmin()
    ? problem("protected_config", 403) : missing();
}
