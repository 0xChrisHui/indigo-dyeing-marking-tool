import { denied, staffAccess } from "@/features/admin/access";
import { orderList } from "@/features/admin/orders";
import { privateJson } from "@/features/customize/http";

export async function GET(request: Request) {
  const staff = await staffAccess(request);
  if (!staff) return denied();
  return privateJson({ items: await orderList(staff, new URL(request.url).searchParams.get("isTest") === "true") });
}
