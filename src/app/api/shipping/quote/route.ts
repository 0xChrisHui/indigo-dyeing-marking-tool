import { withDatabase } from "@/lib/db/server";
import { invalid, missing, privateJson } from "@/features/customize/http";
import { readFixture } from "@/features/checkout/fixture-config";
import { orderInput, quoteInput } from "@/features/checkout/input";
import { itemPrice } from "@/features/checkout/prices";
import { currentSession } from "@/features/checkout/session";
import { lockQuote, shippingQuote } from "@/features/checkout/shipping";

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL || !process.env.JOBS_SHARED_SECRET) return missing();
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const input = quoteInput.safeParse({ ...query, quantity: Number(query.quantity) });
  const size = orderInput.shape.size.optional().safeParse(query.size);
  if (!input.success || !size.success) return invalid();
  const { run } = await currentSession(request);
  return withDatabase({ kind: run ? "system" : "guest" }, async (db) => {
    const fixture = await readFixture(db, run?.runId);
    const quote = await shippingQuote(db, input.data, fixture ? new Date(fixture.clock) : new Date(), fixture?.usRateCentsPerKg);
    if (!quote) return privateJson({ code: "destination_unsupported" }, 422);
    const price = size.data && await itemPrice(db, { product: input.data.category, size: size.data }, quote.fx);
    if (size.data && !price) return privateJson({ code: "price_unavailable" }, 422);
    const item = size.data && price ? { size: size.data, ...price } : undefined;
    const quoteToken = item || fixture ? lockQuote(input.data, quote, run?.runId, item) : undefined;
    return privateJson({ ...quote, item, quoteToken });
  });
}
