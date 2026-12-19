import { z } from "zod";
import { blobStore } from "@/lib/blob";
import { allow, limited, missing, privateJson, sameSite } from "@/features/customize/http";
import { available, currentSession } from "@/features/customize/session";
import { findUpload } from "@/features/customize/store";
import { completeIntent } from "@/features/customize/uploads";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!available() || !sameSite(request)) return missing();
  const { owner, run } = await currentSession(request);
  const { id } = await params;
  if (!owner || !z.uuid().safeParse(id).success) return missing();
  if (!await allow(request, "upload-complete", 12, run?.runId)) return limited();
  const intent = await findUpload(id, owner);
  if (!intent || intent.status === "withdrawn") return missing();
  const blob = Boolean(blobStore("uploads"));
  if (!blob && process.env.TARGET_KIND === "manual-test") return missing();
  const completed = await completeIntent(intent, { blob });
  return completed ? new Response(null, { status: 204 }) : privateJson({ code: "invalid_image" }, 422);
}
