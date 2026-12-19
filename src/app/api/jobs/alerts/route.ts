import { authorizeJobs } from "@/lib/access";
import { opsAlertType, queueFailureAlerts } from "@/lib/jobs/ops-alerts";
import { runJobs } from "@/lib/jobs/runner";
import { privateJson, missing } from "@/features/customize/http";
import { scanAlerts } from "@/features/admin/alerts";

export async function POST(request: Request) {
  if (!authorizeJobs(request)) return missing();
  const now = new Date();
  const created = await scanAlerts(now);
  if (process.env.TARGET_KIND === "manual-test") {
    await queueFailureAlerts(now);
    await runJobs(now, { types: ["alerts.deliver", opsAlertType] });
  }
  return privateJson({ created });
}
