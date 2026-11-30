import { staffAccess, denied } from "@/features/admin/access";
import { leadsFor } from "@/features/admin/records";
import { privateJson } from "@/features/customize/http";

export async function GET(request: Request) {
  const staff = await staffAccess(request);
  return staff ? privateJson({ items: await leadsFor(staff) }) : denied();
}
