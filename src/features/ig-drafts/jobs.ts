import type { FailureNotices, JobHandlers } from "@/lib/jobs/types";
import { generateDrafts } from "./generation";
import { generationType } from "./model";

export const jobs: JobHandlers = { [generationType]: generateDrafts };
export const failureNotices: FailureNotices = { [generationType]: "instagram_generation_failed" };
