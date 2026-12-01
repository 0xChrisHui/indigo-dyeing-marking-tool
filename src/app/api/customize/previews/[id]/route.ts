import { z } from "zod";
import { missing } from "@/features/customize/http";
import { previewMedia } from "@/features/customize/previews";
import { available, currentSession } from "@/features/customize/session";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!available()) return missing();
  const { id } = await params;
  const { owner } = await currentSession(request);
  if (!owner || !z.uuid().safeParse(id).success) return missing();
  return await previewMedia(owner, id) ?? missing();
}
