import "server-only";
import { z } from "zod";
import { snapshotForOwner } from "./previews";
import { available, currentSession } from "./session";

export async function readPreviewSnapshot(request: Request, previewId: string) {
  if (!available() || !z.uuid().safeParse(previewId).success) return null;
  const { owner } = await currentSession(request);
  return owner ? snapshotForOwner(owner, previewId) : null;
}
