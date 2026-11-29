import { adapterDiagnostics } from "@/lib/adapters/resolver";

export async function GET() {
  return Response.json({
    target: process.env.TARGET_KIND ?? "local-dev",
    revision: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
    ...await adapterDiagnostics(),
  }, { headers: { "Cache-Control": "no-store" } });
}
