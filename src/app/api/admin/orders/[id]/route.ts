import { denied, staffAccess } from "@/features/admin/access";
import { orderDetail } from "@/features/admin/orders";
import { missing, privateJson } from "@/features/customize/http";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await staffAccess(request);
  if (!staff) return denied();
  const order = await orderDetail(staff, (await params).id);
  return order ? privateJson(order) : missing();
}
