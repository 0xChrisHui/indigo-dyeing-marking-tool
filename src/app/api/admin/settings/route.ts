import { denied, staffAccess } from "@/features/admin/access";
import { changeSettings, settingsFor, settingsInput } from "@/features/admin/settings";
import { findFixture } from "@/features/admin/model";
import { invalid, privateJson, readJson, sameSite } from "@/features/customize/http";

export async function GET(request: Request) {
  const staff = await staffAccess(request);
  return staff ? privateJson(await settingsFor(staff)) : denied();
}

export async function PATCH(request: Request) {
  if (!sameSite(request)) return denied();
  const staff = await staffAccess(request);
  if (!staff) return denied();
  const input = settingsInput.safeParse(await readJson(request)).data;
  if (!input) return invalid();
  if (!await changeSettings(staff, input)) return privateJson({ code: "setting_unavailable" }, 409);
  if (staff.fixture) {
    const saved = await findFixture(staff.fixture.run_id);
    if (!saved) return denied();
    return privateJson(await settingsFor({ ...staff, fixture: saved }));
  }
  return privateJson(await settingsFor(staff));
}
