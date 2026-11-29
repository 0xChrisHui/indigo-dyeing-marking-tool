export type Job = Readonly<{ id: string; type: string; idempotencyKey: string; attempts: number }>;
export type JobHandler = (job: Job) => Promise<void>;
export type JobHandlers = Readonly<Record<string, JobHandler>>;
// A feature may name the notification kind recorded when one of its job types ends in "failed".
// Job types without an entry use "job_failed".
export type FailureNotices = Readonly<Record<string, string>>;
export type JobsModule = Readonly<{ jobs: JobHandlers; failureNotices?: FailureNotices }>;
// A scoped run only touches the listed job types and, for acceptance runs, the tasks queued
// under that synthetic run. An unscoped run never touches tasks queued for an acceptance run.
export type JobScope = Readonly<{ types?: readonly string[]; acceptanceRun?: string }>;
