import { reconcileUpload } from "@/lib/uploads";
import { deliverFailureAlert, opsAlertType } from "@/lib/jobs/ops-alerts";
import type { JobHandlers } from "@/lib/jobs/types";

export const jobs: JobHandlers = {
  "foundation.upload": (job) => reconcileUpload(job.idempotencyKey),
  "foundation.webhook": async () => {},
  "foundation.rehearsal": async (job) => {
    if (job.attempts === 1) throw new Error("Simulated first-attempt failure.");
  },
  // Always fails, so a test target can drive one task to its retry limit and watch the operations alert follow.
  "foundation.drill": async () => { throw new Error("Deliberate failure for the alert drill."); },
  [opsAlertType]: (job) => deliverFailureAlert(job),
};
