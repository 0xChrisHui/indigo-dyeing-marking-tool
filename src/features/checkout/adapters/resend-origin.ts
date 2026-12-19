import { createHash } from "node:crypto";

// SHA-256 of the official Resend HTTPS API origin. Keep the host itself in the controlled environment.
const officialOrigin = "3c3701af4b97dfb02fe6d808289f840b3cf53799990367bd30273b57ec36786f";

export function isResendOrigin(origin: string) {
  return createHash("sha256").update(origin).digest("hex") === officialOrigin;
}
