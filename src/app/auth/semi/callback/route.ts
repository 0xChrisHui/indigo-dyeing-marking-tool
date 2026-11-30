import { complete, semiError, semiRedirect } from "@/features/admin/adapters/auth-semi/flow";

export async function GET(request: Request) {
  try {
    await complete(request);
    return semiRedirect("/admin", 303);
  } catch (error) {
    return semiError(error);
  }
}
