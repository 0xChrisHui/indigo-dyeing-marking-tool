import { staffAccess, denied } from "@/features/admin/access";
import { withdraw } from "@/features/admin/records";
import { missing, privateJson, sameSite } from "@/features/customize/http";

export async function POST(request: Request, { params }: { params: Promise<{ uploadId: string }> }) {
  if (!sameSite(request)) return denied();
  const staff = await staffAccess(request);
  if (!staff) return denied();
  return await withdraw(staff, (await params).uploadId) ? privateJson({ ok: true }) : missing();
}
