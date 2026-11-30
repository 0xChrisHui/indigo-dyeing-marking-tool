import { z } from "zod";
import type { JobHandlers } from "@/lib/jobs/types";
import { reconcileType } from "./model";
import { reconcile } from "./store";

export const jobs: JobHandlers = {
  [reconcileType]: async (job) => {
    const result = await reconcile(z.uuid().parse(job.idempotencyKey.split(":").at(-1)), true);
    if (result === "unavailable" || result === "mismatch") throw new Error("Rice lookup could not be verified.");
  },
};
