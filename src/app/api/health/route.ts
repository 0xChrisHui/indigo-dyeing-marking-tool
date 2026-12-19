import { usesDisposableSchema } from "@/lib/acceptance/mode";
import { adapterDiagnostics } from "@/lib/adapters/resolver";
import { isProduction } from "@/lib/environment";
import { productionIsolation } from "@/lib/db/isolation";

export async function GET() {
  const body = {
    target: process.env.TARGET_KIND ?? "local-dev",
    revision: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
    schemaMode: usesDisposableSchema() ? "disposable" : "shared",
  };
  if (!isProduction(process.env)) return Response.json({ ...body, ...await adapterDiagnostics() }, { headers: { "Cache-Control": "no-store" } });
  // The public production answer is four fields: no adapter modes, call counts, names, hosts or roles.
  const isolation = await productionIsolation();
  return Response.json({ ...body, isolation }, { status: isolation ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
