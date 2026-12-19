import { denied, staffAccess } from "@/features/admin/access";
import { changeRate, rateInput } from "@/features/admin/settings";
import { invalid, missing, privateJson, readJson, sameSite } from "@/features/customize/http";

export async function PATCH(request: Request, { params }: { params: Promise<{ country: string }> }) {
  if (!sameSite(request)) return denied();
  const staff = await staffAccess(request);
  if (!staff) return denied();
  const input = rateInput.safeParse(await readJson(request)).data;
  if (!input) return invalid();
  return await changeRate(staff, (await params).country, input.centsPerKg) ? privateJson(input) : missing();
}
