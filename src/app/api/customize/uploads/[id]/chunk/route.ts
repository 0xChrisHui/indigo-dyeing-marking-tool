import { z } from "zod";
import { allow, invalid, limited, missing, readBytes, sameSite } from "@/features/customize/http";
import { available, currentSession } from "@/features/customize/session";
import { chunkSize, uploadLimit } from "@/features/customize/upload-config";
import { acceptChunk, completeIntent } from "@/features/customize/uploads";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!available() || process.env.TARGET_KIND !== "test" || !sameSite(request)) return missing();
  const { owner, run } = await currentSession(request);
  const { id } = await params;
  if (!owner || !z.uuid().safeParse(id).success) return missing();
  if (!await allow(request, "upload-chunk", 120, run?.runId)) return limited();
  const range = new URL(request.url).searchParams.get("offset") ?? "";
  if (!/^\d{1,8}$/.test(range) || Number(range) >= uploadLimit) return invalid();
  const bytes = await readBytes(request, chunkSize);
  if (!bytes?.length) return invalid();
  const receipt = await acceptChunk(id, owner, Number(range), bytes);
  if (!receipt) return missing();
  const headers = new Headers();
  if (receipt.complete) {
    // A finished mock transport can acknowledge its validation on the last chunk response.
    headers.set("X-Customize-Upload", await completeIntent(receipt.complete.intent, { blob: false, bytes: receipt.complete.bytes }) ? "ready" : "invalid");
  }
  return new Response(null, { status: 204, headers });
}
