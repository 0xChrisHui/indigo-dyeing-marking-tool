import { withDatabase } from "@/lib/db/server";
import { invalid, missing, privateJson } from "@/features/customize/http";
import { readFixture } from "@/features/checkout/fixture-config";
import { quoteInput } from "@/features/checkout/input";
import { currentSession } from "@/features/checkout/session";
import { lockQuote, shippingQuote } from "@/features/checkout/shipping";

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL || !process.env.JOBS_SHARED_SECRET) return missing();
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const input = quoteInput.safeParse({ ...query, quantity: Number(query.quantity) });
  if (!input.success) return invalid();
  const { run } = await currentSession(request);
  return withDatabase({ kind: run ? "system" : "guest" }, async (db) => {
    const fixture = await readFixture(db, run?.runId);
    const quote = await shippingQuote(db, input.data, fixture ? new Date(fixture.clock) : new Date(), fixture?.usRateCentsPerKg);
    return quote ? privateJson({ ...quote, quoteToken: lockQuote(input.data, quote, run?.runId) }) : privateJson({ code: "destination_unsupported" }, 422);
  });
}
