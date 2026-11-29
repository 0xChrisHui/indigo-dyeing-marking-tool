import { reconcileUpload } from "@/lib/uploads";
import type { JobHandlers } from "@/lib/jobs/types";

export const jobs: JobHandlers = {
  "foundation.upload": (job) => reconcileUpload(job.idempotencyKey),
  "foundation.webhook": async () => {},
  "foundation.rehearsal": async (job) => {
    if (job.attempts === 1) throw new Error("Simulated first-attempt failure.");
  },
};
