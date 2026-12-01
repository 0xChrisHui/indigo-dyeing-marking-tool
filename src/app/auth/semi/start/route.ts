import { begin, semiError, semiRedirect } from "@/features/admin/adapters/auth-semi/flow";

export async function GET(request: Request) {
  try { return semiRedirect(await begin(request), 302); }
  catch (error) { return semiError(error); }
}
