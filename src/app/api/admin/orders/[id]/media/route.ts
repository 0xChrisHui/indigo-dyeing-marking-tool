import { denied, staffAccess } from "@/features/admin/access";
import { readMedia } from "@/features/admin/orders";
import { missing } from "@/features/customize/http";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await staffAccess(request);
  if (!staff) return denied();
  return await readMedia(staff, (await params).id) ?? missing();
}
