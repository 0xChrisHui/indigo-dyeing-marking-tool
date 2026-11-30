import { z } from "zod";

export const subjectSchema = z.string().min(1).max(512).regex(/^[^\u0000-\u001f\u007f]+$/);

// Semi documents `sub` as a string or a safe integer; the identity key is the exact string form of either.
export function normalizeSubject(value: unknown) {
  const sub = typeof value === "string" ? value.trim() : Number.isSafeInteger(value) ? String(value) : "";
  return subjectSchema.safeParse(sub).success ? sub : null;
}
