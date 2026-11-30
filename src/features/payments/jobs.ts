import type { JobHandlers } from "@/lib/jobs/types";
import { reconcileCard, reconcileType } from "./card";
import { uuid } from "./model";

export const jobs: JobHandlers = {
  [reconcileType]: async (task) => {
    await reconcileCard(uuid.parse(task.idempotencyKey.split(":").at(-1)));
  },
};
