import type { JobHandlers } from "@/lib/jobs/types";
import { reconcileCard, reconcileType } from "./card";

export const jobs: JobHandlers = {
  [reconcileType]: async (task) => {
    await reconcileCard(task.idempotencyKey);
  },
};
