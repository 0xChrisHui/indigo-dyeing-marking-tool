import { z } from "zod";
import { allow, limited, missing } from "@/features/customize/http";
import { available, currentSession } from "@/features/customize/session";
import { findUpload } from "@/features/customize/store";
import { uploadMedia } from "@/features/customize/uploads";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!available()) return missing();
  const { owner, run } = await currentSession(request);
  const { id } = await params;
  if (!owner || !z.uuid().safeParse(id).success) return missing();
  const upload = await findUpload(id, owner);
  if (!upload || upload.status !== "ready") return missing();
  if (!await allow(request, "upload-media", 30, run?.runId)) return limited();
  return await uploadMedia(upload) ?? missing();
}
