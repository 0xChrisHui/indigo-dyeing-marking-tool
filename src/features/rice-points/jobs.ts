import { z } from "zod";
import type { JobHandlers } from "@/lib/jobs/types";
import { reconcileType } from "./model";
import { reconcile } from "./store";
import { scanReconciliation, sweepPrefix } from "./reconciliation-queue";

export const jobs: JobHandlers = {
  [reconcileType]: async (job) => {
    if (job.idempotencyKey.startsWith(sweepPrefix)) {
      await scanReconciliation(new Date(), null, job.id);
      return;
    }
    const result = await reconcile(z.uuid().parse(job.idempotencyKey.split(":").at(-1)));
    if (result === "unavailable" || result === "mismatch") throw new Error("Rice lookup could not be verified.");
  },
};
