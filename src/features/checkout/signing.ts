import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export function signedValue(purpose: string, value: string) {
  const secret = process.env.JOBS_SHARED_SECRET;
  if (!secret) throw new Error("Configure checkout signing.");
  return createHmac("sha256", secret).update(purpose + ":" + value).digest("base64url");
}

export function signPayload(purpose: string, data: unknown) {
  const value = Buffer.from(JSON.stringify(data)).toString("base64url");
  return value + "." + signedValue(purpose, value);
}

export function verifyPayload(purpose: string, token?: string): unknown {
  if (!token || token.length > 1800 || !process.env.JOBS_SHARED_SECRET) return null;
  const [value, mac, extra] = token.split(".");
  if (!value || !mac || extra !== undefined) return null;
  const expected = Buffer.from(signedValue(purpose, value));
  const received = Buffer.from(mac);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  try {
    return JSON.parse(Buffer.from(value, "base64url").toString());
  } catch {
    return null;
  }
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
