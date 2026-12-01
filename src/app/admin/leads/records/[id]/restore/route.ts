import { staffAccess, denied } from "@/features/admin/access";
import { updateLead } from "@/features/admin/records";
import { missing, privateJson, sameSite } from "@/features/customize/http";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameSite(request)) return denied();
  const staff = await staffAccess(request);
  if (!staff) return denied();
  return await updateLead(staff, (await params).id, "restore") ? privateJson({ ok: true }) : missing();
}
