import { trustedRelay } from "@/lib/routing";

// Relay self-check and health-check target. Reports where the request came from: "edge" only when the
// request carries the valid relay secret header, otherwise "direct". It never echoes the secret.
export async function GET(request: Request) {
  const source = trustedRelay(request.headers, process.env.EDGE_PROXY_SECRET) ? "edge" : "direct";
  return Response.json({ ok: true, source }, { headers: { "Cache-Control": "no-store" } });
}
