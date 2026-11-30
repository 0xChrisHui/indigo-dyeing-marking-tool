import { z } from "zod";
import { fixtureActors } from "@/features/checkout/session";
import { invalid, missing, readJson, sameSite } from "@/features/customize/http";
import { activeRun, fixtureAccess, setPaymentFixtureSession } from "@/features/payments/acceptance";

export async function POST(request: Request) {
  if (!fixtureAccess(request) || !sameSite(request)) return missing();
  const run = await activeRun(request);
  if (!run) return missing();
  const data = z.object({ actor: fixtureActors }).safeParse(await readJson(request));
  if (!data.success) return invalid();
  await setPaymentFixtureSession(run, data.data.actor);
  return new Response(null, { status: 204 });
}
