import { denied, staffAccess } from "@/features/admin/access";
import { shipOrder, shipmentInput } from "@/features/admin/orders";
import { invalid, missing, privateJson, readJson, sameSite } from "@/features/customize/http";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameSite(request)) return denied();
  const staff = await staffAccess(request);
  if (!staff) return denied();
  const input = shipmentInput.safeParse(await readJson(request)).data;
  if (!input) return invalid();
  const result = await shipOrder(staff, (await params).id, input);
  return result.ok ? privateJson({ state: result.order.status }) :
    result.reason === "not_found" ? missing() : privateJson({ code: result.reason }, 409);
}
