import { blobStore } from "@/lib/blob";
import { allow, invalid, limited, missing, privateJson, readJson, sameSite } from "@/features/customize/http";
import { available, mutationSession } from "@/features/customize/session";
import { uploadIntent } from "@/features/customize/store";
import { registerIntent } from "@/features/customize/uploads";

export async function POST(request: Request) {
  if (!available() || !sameSite(request)) return missing();
  const parsed = uploadIntent.safeParse(await readJson(request));
  if (!parsed.success) return invalid();
  const session = await mutationSession(request);
  if (!session.owner) return missing();
  if (!await allow(request, "upload-intent", 12, session.run?.runId)) return limited();
  const blob = Boolean(blobStore("uploads"));
  if (!blob && process.env.TARGET_KIND === "manual-test") return privateJson({ code: "upload_unavailable" }, 503);
  const intent = await registerIntent({ ...session, owner: session.owner }, parsed.data, blob);
  return intent ? privateJson(intent) : privateJson({ code: "upload_conflict" }, 409);
}
