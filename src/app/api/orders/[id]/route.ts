import { z } from "zod";
import { missing, privateJson } from "@/features/customize/http";
import { readBuyerOrder } from "@/features/checkout/orders";
import { available, currentSession } from "@/features/checkout/session";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  if (!available() || !id.success) return missing();
  const order = await readBuyerOrder(id.data, await currentSession(request));
  return order ? privateJson(order) : missing();
}
