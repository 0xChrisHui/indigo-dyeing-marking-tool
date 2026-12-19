import { authorizeCron } from "@/lib/access";
import { opsAlertType, queueFailureAlerts } from "@/lib/jobs/ops-alerts";
import { runJobs } from "@/lib/jobs/runner";

// The production schedule (vercel.json) calls this with the project's CRON_SECRET. Anything else gets a plain 404,
// as does every non-production target. It only forwards pending failure alerts: the controlled launch queues no
// buyer-facing work.
export async function GET(request: Request) {
  if (!authorizeCron(request)) return new Response(null, { status: 404 });
  try {
    const now = new Date();
    const queued = await queueFailureAlerts(now);
    const claimed = await runJobs(now, { types: [opsAlertType] });
    return Response.json({ queued, claimed }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return new Response(null, { status: 500 });
  }
}
