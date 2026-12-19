import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { z } from "zod";
import { blobStore } from "@/lib/blob";
import { allow, invalid, limited, missing, privateJson, readJson, sameSite } from "@/features/customize/http";
import { available, currentSession } from "@/features/customize/session";
import { findUpload } from "@/features/customize/store";

const tokenRequest = z.object({
  type: z.literal("blob.generate-client-token"),
  payload: z.object({ pathname: z.string().max(160), clientPayload: z.uuid(), multipart: z.boolean() }),
});

export async function POST(request: Request) {
  if (!available() || !sameSite(request)) return missing();
  const store = blobStore("uploads");
  if (!store) return missing();
  const input = tokenRequest.safeParse(await readJson(request));
  if (!input.success) return invalid();
  const { owner } = await currentSession(request);
  if (!owner) return missing();
  if (!await allow(request, "upload-token", 6)) return limited();
  const { pathname, clientPayload } = input.data.payload;
  const intent = await findUpload(clientPayload, owner);
  if (!intent || intent.status !== "intent" || intent.pathname !== pathname || intent.expires_at.getTime() <= Date.now()) return missing();
  const clientToken = await generateClientTokenFromReadWriteToken({
    token: store.token, pathname, allowedContentTypes: [intent.content_type], maximumSizeInBytes: intent.byte_size,
    validUntil: intent.expires_at.getTime(), addRandomSuffix: false, allowOverwrite: false,
  });
  return privateJson({ type: input.data.type, clientToken });
}
