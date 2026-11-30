import { z } from "zod";
import { clientIp } from "@/lib/routing";
import { runJobs } from "@/lib/jobs/runner";
import { queueFromConsole } from "@/features/ig-drafts/generation";
import { canExport, generationType } from "@/features/ig-drafts/model";
import { draftImage, draftPack, packDownload } from "@/features/ig-drafts/pack";
import { advanceDraft, findDraft } from "@/features/ig-drafts/queue";
import { draftAdmin } from "@/features/ig-drafts/scope";

type Context = { params: Promise<{ action: string[] }> };
const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const reply = (code: string, status: number) => Response.json({ code }, { status, headers: privateHeaders });
const notFound = () => reply("not_found", 404);

export async function GET(request: Request, { params }: Context) {
  const scope = await draftAdmin(request);
  if (!scope) return reply("forbidden", 403);
  const [area, id, action, extra] = (await params).action;
  if (area !== "drafts" || !id || !z.uuid().safeParse(id).success || extra || (action !== "download" && action !== "image")) return notFound();
  const draft = await findDraft(scope, id);
  if (!draft) return notFound();
  const subject = clientIp(request.headers);
  if (action === "image") return draftImage(scope, draft.sampleId, subject);
  if (!canExport(draft.status)) return reply("invalid_transition", 409);
  if (!draft.ready) return reply("content_unavailable", 409);
  const archive = await draftImage(scope, draft.sampleId, subject).then((image) => draftPack(image, draft.caption)).catch(() => undefined);
  if (!archive) return reply("image_unavailable", 409);
  const response = packDownload(archive, request, {
    ...privateHeaders, "Content-Type": "application/zip",
    "Content-Disposition": 'attachment; filename="instagram-' + id + '.zip"',
  });
  if (!response.ok) return response;
  if (response.status === 206 && draft.status === "approved") return reply("invalid_transition", 409);
  const result = await advanceDraft(scope, id, "export");
  if (result === "not_found") return notFound();
  if (result !== "ok") return reply(result, 409);
  return response;
}

// Next.js otherwise dispatches HEAD through GET, which would consume the export.
export function HEAD() {
  return new Response(null, { status: 405, headers: { ...privateHeaders, Allow: "GET, POST" } });
}

export async function POST(request: Request, { params }: Context) {
  const scope = await draftAdmin(request);
  if (!scope) return reply("forbidden", 403);
  const [area, id, action, extra] = (await params).action;
  if (area !== "drafts" || extra) return notFound();
  if (id === "generate" && action === undefined) {
    const taskId = await queueFromConsole(scope);
    if (!taskId) return notFound();
    if (!scope.run) await runJobs(new Date(), { types: [generationType] });
    if (request.headers.get("content-type") === "application/x-www-form-urlencoded") {
      return new Response(null, { status: 303, headers: { ...privateHeaders, Location: "/admin/instagram?queued=1" } });
    }
    return Response.json({ id: taskId }, { status: 202, headers: privateHeaders });
  }
  if (!id || !z.uuid().safeParse(id).success || (action !== "approve" && action !== "register")) return notFound();
  const result = await advanceDraft(scope, id, action);
  if (result === "not_found") return notFound();
  return reply(result, result === "ok" ? 200 : 409);
}
