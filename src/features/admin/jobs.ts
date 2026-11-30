import type { JobHandlers } from "@/lib/jobs/types";
import { deliverAlert, scanAlerts } from "./alerts";

export const jobs: JobHandlers = {
  "alerts.scan": async () => { await scanAlerts(new Date()); },
  "alerts.deliver": async (job) => deliverAlert(job.idempotencyKey),
};
