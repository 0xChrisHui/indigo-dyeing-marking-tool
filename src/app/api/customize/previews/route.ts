import { z } from "zod";
import { regionKey } from "@/lib/contracts";
import { allow, invalid, limited, missing, privateJson, readJson, sameSite } from "@/features/customize/http";
import { readState, requestPreview, retryPreview, runPreviewJobs } from "@/features/customize/previews";
import { available, currentSession, mutationSession } from "@/features/customize/session";
import { previewInput } from "@/features/customize/store";

export async function GET(request: Request) {
  if (!available()) return privateJson({ uploadId: null });
  const query = new URL(request.url).searchParams;
  const region = regionKey.safeParse(query.get("region"));
  const id = z.uuid().optional().safeParse(query.get("id") ?? undefined);
  if (!region.success || !id.success) return invalid();
  const { owner } = await currentSession(request);
  return privateJson(owner ? await readState(owner, region.data, id.data) : { uploadId: null });
}

export async function POST(request: Request) {
  if (!available() || !sameSite(request)) return missing();
  const input = previewInput.safeParse(await readJson(request));
  if (!input.success) return invalid();
  const session = await mutationSession(request);
  if (!session.owner) return missing();
  if (!await allow(request, "preview", 35, session.run?.runId)) return limited();
  const result = await requestPreview({ ...session, owner: session.owner }, input.data);
  if (result.kind === "limit") return privateJson({ code: "daily_limit" }, 429);
  if (result.kind === "missing") return missing();
  await runPreviewJobs(session, result.now);
  return privateJson(await readState(session.owner, input.data.region, result.id));
}

export async function PATCH(request: Request) {
  if (!available() || !sameSite(request)) return missing();
  const input = z.strictObject({ id: z.uuid(), region: regionKey }).safeParse(await readJson(request));
  if (!input.success) return invalid();
  const session = await currentSession(request);
  if (!session.owner) return missing();
  if (!await allow(request, "preview-retry", 30, session.run?.runId)) return limited();
  await retryPreview({ ...session, owner: session.owner }, input.data.id);
  const state = await readState(session.owner, input.data.region, input.data.id);
  return state.preview ? privateJson(state) : missing();
}
