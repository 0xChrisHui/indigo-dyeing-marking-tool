import { z } from "zod";

export const messageLimit = 2;
export const messageMaxLength = 2000;

export const contactInput = z.strictObject({
  email: z.string().trim().max(254).pipe(z.email()),
  message: z.string().trim().min(1).max(messageMaxLength).refine((value) => !value.includes("\0")),
});

export type ContactInput = z.infer<typeof contactInput>;

export async function readContactInput(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json" || !request.body) {
    return contactInput.safeParse(null);
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let json = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 16_384) {
        await reader.cancel();
        return contactInput.safeParse(null);
      }
      json += decoder.decode(value, { stream: true });
    }
    return contactInput.safeParse(JSON.parse(json + decoder.decode()));
  } catch {
    return contactInput.safeParse(null);
  } finally {
    reader.releaseLock();
  }
}
