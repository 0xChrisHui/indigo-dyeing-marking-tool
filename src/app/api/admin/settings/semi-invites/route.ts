import { z } from "zod";
import { denied, staffAccess } from "@/features/admin/access";
import { invitationOrigin } from "@/features/admin/adapters/auth-semi/flow";
import { createInvitation, invitationRole, revokeInvitation } from "@/features/admin/invitations";
import { privateJson, readJson, sameSite } from "@/features/customize/http";

const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), role: invitationRole }).strict(),
  z.object({ action: z.literal("revoke"), id: z.uuid() }).strict(),
]);

export async function POST(request: Request) {
  if (!sameSite(request)) return denied();
  const staff = await staffAccess(request);
  if (staff?.role !== "admin") return denied();
  const origin = invitationOrigin(staff);
  if (!origin) return privateJson({ code: "semi_unavailable" }, 404);

  const parsed = command.safeParse(await readJson(request));
  if (!parsed.success) return privateJson({ code: "invalid_request" }, 400);
  const data = parsed.data;
  if (data.action === "create") return privateJson(await createInvitation(staff, data.role, origin), 201);
  return await revokeInvitation(staff, data.id)
    ? new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } })
    : privateJson({ code: "invitation_unavailable" }, 409);
}
