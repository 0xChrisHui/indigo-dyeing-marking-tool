import { staffAccess, denied } from "@/features/admin/access";
import { withdrawalsFor } from "@/features/admin/records";
import { privateJson } from "@/features/customize/http";

export async function GET(request: Request) {
  const staff = await staffAccess(request);
  return staff ? privateJson({ items: await withdrawalsFor(staff) }) : denied();
}
