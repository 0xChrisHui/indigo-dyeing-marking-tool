import { begin, SemiRejection, semiError, semiRedirect } from "@/features/admin/adapters/auth-semi/flow";
import { opaque } from "@/features/admin/sessions";
import { readBytes, sameSite } from "@/features/customize/http";

export async function POST(request: Request) {
  try {
    // The invitation page hides its referrer, so a same-origin browser form can send Origin: null.
    const sameOriginForm = request.headers.get("sec-fetch-site") === "same-origin" && request.headers.get("origin") === "null";
    if (!sameOriginForm && (!request.headers.has("origin") || !sameSite(request))) throw new SemiRejection(403);
    const body = await readBytes(request, 256);
    const values = new URLSearchParams(body?.toString());
    const token = opaque.safeParse(values.get("token"));
    if (!token.success || values.size !== 1) throw new SemiRejection(400);
    return semiRedirect(await begin(request, token.data), 303);
  } catch (error) {
    return semiError(error);
  }
}
