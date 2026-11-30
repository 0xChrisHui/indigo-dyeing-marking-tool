import type { JobHandlers } from "@/lib/jobs/types";
import { scanAlerts } from "./alerts";

export const jobs: JobHandlers = { "alerts.scan": async () => { await scanAlerts(new Date()); } };
