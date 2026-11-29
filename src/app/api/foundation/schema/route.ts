import { testTarget } from "@/lib/access";
import { withDatabase } from "@/lib/db/server";

export async function GET() {
  if (!testTarget() || !process.env.DATABASE_URL) return new Response(null, { status: 404 });
  await withDatabase({ kind: "guest" }, (db) => db.query("select region_key from regions limit 1"));
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
