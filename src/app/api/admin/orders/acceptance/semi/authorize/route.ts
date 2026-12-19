import { authorizeMock, semiError, semiRedirect } from "@/features/admin/adapters/auth-semi/flow";

export async function GET(request: Request) {
  try { return semiRedirect(await authorizeMock(request), 302); }
  catch (error) { return semiError(error); }
}
