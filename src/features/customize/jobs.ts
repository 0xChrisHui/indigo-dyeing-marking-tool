import type { JobHandlers } from "@/lib/jobs/types";
import { generatePreview, previewType } from "./previews";
import { reconcile, reconcileType } from "./uploads";

export const jobs: JobHandlers = {
  [previewType]: ({ idempotencyKey }) => generatePreview(idempotencyKey),
  [reconcileType]: ({ idempotencyKey }) => reconcile(idempotencyKey),
};
