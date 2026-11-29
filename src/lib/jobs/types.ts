export type Job = Readonly<{ id: string; type: string; idempotencyKey: string; attempts: number }>;
export type JobHandler = (job: Job) => Promise<void>;
export type JobHandlers = Readonly<Record<string, JobHandler>>;
