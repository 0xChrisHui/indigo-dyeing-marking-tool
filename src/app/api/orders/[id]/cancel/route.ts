import { z } from "zod";
import { invalid, missing, privateJson, readJson, sameSite } from "@/features/customize/http";
import { transitionOrder } from "@/features/checkout/api/transition-order";
import { version } from "@/features/checkout/input";
import { available, currentSession, hasOrderAccess } from "@/features/checkout/session";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  if (!available() || !sameSite(request) || !id.success) return missing();
  const { owner } = await currentSession(request);
  const redeemed = await hasOrderAccess(id.data);
  if (!owner && !redeemed) return missing();
  const input = z.strictObject({ expectedVersion: version }).safeParse(await readJson(request));
  if (!input.success) return invalid();
  const result = await transitionOrder({ buyerCancellation: { orderId: id.data, ...input.data, owner, redeemed } });
  if (!result.ok) return result.reason === "not_found" ? missing() : privateJson({ code: result.reason }, 409);
  return privateJson({ id: id.data, state: result.order.status, version: result.order.version });
}
