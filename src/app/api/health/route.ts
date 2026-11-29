import { usesDisposableSchema } from "@/lib/acceptance/mode";
import { adapterDiagnostics } from "@/lib/adapters/resolver";

export async function GET() {
  return Response.json({
    target: process.env.TARGET_KIND ?? "local-dev",
    revision: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
    schemaMode: usesDisposableSchema() ? "disposable" : "shared",
    ...await adapterDiagnostics(),
  }, { headers: { "Cache-Control": "no-store" } });
}
