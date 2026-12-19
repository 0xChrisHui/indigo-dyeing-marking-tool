import { authorizeJobs } from "@/lib/access";
import { rateLimit } from "@/lib/limits";
import { clientIp } from "@/lib/routing";
import { scanReconciliation } from "@/features/rice-points/reconciliation-queue";
import { riceJson } from "@/features/rice-points/store";

export async function POST(request: Request) {
  if (!authorizeJobs(request)) return riceJson({ code: "not_found" }, 404);
  if (!await rateLimit("rice-reconcile", clientIp(request.headers), 10)) {
    return riceJson({ code: "rate_limited" }, 429);
  }
  return riceJson({ queued: await scanReconciliation(new Date(), null) });
}
