import { z } from "zod";
import { authorizeJobs } from "@/lib/access";
import { enqueueJob, runJobs } from "@/lib/jobs/runner";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";

const input = z.object({ id: z.uuid(), now: z.iso.datetime(), drill: z.boolean().optional() });

export async function POST(request: Request) {
  if (!authorizeJobs(request) || !process.env.DATABASE_URL) return new Response(null, { status: 404 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  if (!await rateLimit("job-rehearsal", clientIp(request.headers), 10)) return new Response(null, { status: 429 });
  const now = new Date(parsed.data.now);
  const id = await enqueueJob(parsed.data.drill ? "foundation.drill" : "foundation.rehearsal",
    (parsed.data.drill ? "drill:" : "rehearsal:") + parsed.data.id, now);
  await runJobs(now);
  return Response.json({ id });
}
