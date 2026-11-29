import { authorizeJobs } from "@/lib/access";
import { queueWeekly } from "@/features/ig-drafts/generation";
import { generationType } from "@/features/ig-drafts/model";
import { runJobs } from "@/lib/jobs/runner";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";

export async function POST(request: Request) {
  if (!authorizeJobs(request)) return new Response(null, { status: 404 });
  if (!await rateLimit("instagram-jobs", clientIp(request.headers), 10)) return new Response(null, { status: 429 });
  const now = new Date();
  const id = await queueWeekly(now);
  const claimed = await runJobs(now, { types: [generationType] });
  return Response.json({ id, claimed }, { headers: { "Cache-Control": "private, no-store" } });
}
