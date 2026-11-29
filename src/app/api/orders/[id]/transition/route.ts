import { z } from "zod";
import { invalid, missing, privateJson, readJson, sameSite } from "@/features/customize/http";
import { transitionOrder } from "@/features/checkout/api/transition-order";
import { transitionInput } from "@/features/checkout/input";
import { available, currentSession } from "@/features/checkout/session";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!available() || !sameSite(request)) return missing();
  const { run, actor } = await currentSession(request);
  const id = z.uuid().safeParse((await params).id);
  if (!run || actor !== "admin" || !id.success) return missing();
  const input = transitionInput.safeParse(await readJson(request));
  if (!input.success) return invalid();
  const result = await transitionOrder({
    fixtureRun: run.runId,
    adminAction: { orderId: id.data, action: input.data.state, actorId: "fixture-admin", expectedVersion: input.data.expectedVersion },
  });
  if (!result.ok) return result.reason === "not_found" ? missing() : privateJson({ code: result.reason }, 409);
  return privateJson({ id: id.data, state: result.order.status, version: result.order.version, expectedShipAt: result.order.promisedShipBy });
}
