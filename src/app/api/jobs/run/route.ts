import { z } from "zod";
import { authorizeJobs } from "@/lib/access";
import { rateLimit } from "@/lib/limits";
import { runJobs } from "@/lib/jobs/runner";
import { clientIp } from "@/lib/routing";

const input = z.object({ now: z.iso.datetime().optional() });

export async function POST(request: Request) {
  if (!authorizeJobs(request)) return new Response(null, { status: 404 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  if (!await rateLimit("jobs-run", clientIp(request.headers), 10)) return new Response(null, { status: 429 });
  const claimed = await runJobs(parsed.data.now ? new Date(parsed.data.now) : new Date());
  return Response.json({ claimed });
}
