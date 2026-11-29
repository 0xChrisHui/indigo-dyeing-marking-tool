import type { FailureNotices, JobHandlers } from "@/lib/jobs/types";
import { generateSample, generationType } from "./generation";

export const jobs: JobHandlers = { [generationType]: generateSample };
export const failureNotices: FailureNotices = { [generationType]: "sample_generation_failed" };
