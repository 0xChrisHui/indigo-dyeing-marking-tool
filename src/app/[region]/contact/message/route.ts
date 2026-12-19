import type { NextRequest } from "next/server";
import { testTarget } from "@/lib/access";
import { usesDisposableSchema } from "@/lib/acceptance/mode";
import { clientIp } from "@/lib/routing";
import { saveContact } from "@/features/storefront/contact-data";
import { contactSession, readContactSession } from "@/features/storefront/contact-fixture";
import { readContactInput } from "@/features/storefront/contact-input";
import { matchesRequestOrigin } from "@/features/storefront/request-origin";

export async function POST(request: NextRequest, { params }: { params: Promise<{ region: string }> }) {
  if ((await params).region !== "cn" || !testTarget()) return new Response(null, { status: 404 });
  const origin = request.headers.get("origin");
  if (origin && !matchesRequestOrigin(request, origin)) return new Response(null, { status: 403 });
  const input = await readContactInput(request);
  if (!input.success) return new Response(null, { status: 400 });

  const secret = process.env.JOBS_SHARED_SECRET;
  if (!secret || !process.env.DATABASE_URL) return new Response(null, { status: 503 });

  try {
    const run = await readContactSession(request, secret);
    if (!run && (usesDisposableSchema() || request.cookies.has(contactSession))) return new Response(null, { status: 404 });
    if (run && !input.data.email.toLowerCase().endsWith("@example.invalid")) return new Response(null, { status: 400 });
    const accepted = await saveContact(input.data, clientIp(request.headers), secret, run);
    if (accepted === null) return new Response(null, { status: 404 });
    return accepted
      ? new Response(null, { status: 201 })
      : new Response(null, { status: 429, headers: { "Retry-After": "60" } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
