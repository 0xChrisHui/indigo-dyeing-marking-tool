import "server-only";
import type { FailureNotices, JobHandler, JobsModule } from "./types";

const loaders: ReadonlyArray<() => Promise<JobsModule>> = [
  () => import("@/features/foundation/jobs"),
  () => import("@/features/storefront/jobs"),
  () => import("@/features/customize/jobs"),
  () => import("@/features/content-library/jobs"),
  () => import("@/features/checkout/jobs"),
  () => import("@/features/ig-drafts/jobs"),
  () => import("@/features/payments/jobs"),
  () => import("@/features/admin/jobs"),
  () => import("@/features/seo-geo/jobs"),
  () => import("@/features/visual-fx/jobs"),
  () => import("@/features/rice-points/jobs"),
  () => import("@/features/template-final/jobs"),
];

export const defaultFailureNotice = "job_failed";
const noticeKind = /^[a-z][a-z0-9_]{2,47}$/;

export type JobRegistry = Readonly<{
  handlers: ReadonlyMap<string, JobHandler>;
  failureNotices: ReadonlyMap<string, string>;
}>;

export async function loadRegistry(): Promise<JobRegistry> {
  const handlers = new Map<string, JobHandler>();
  const failureNotices = new Map<string, string>();
  for (const feature of await Promise.all(loaders.map((load) => load()))) {
    for (const [name, handler] of Object.entries(feature.jobs)) {
      if (handlers.has(name)) throw new Error("Register each job type with exactly one owner.");
      handlers.set(name, handler);
    }
    for (const [name, kind] of Object.entries((feature.failureNotices ?? {}) as FailureNotices)) {
      if (!Object.hasOwn(feature.jobs, name) || !noticeKind.test(kind)) {
        throw new Error("Name a failure notice only for a job type this feature registers, in lower snake case.");
      }
      failureNotices.set(name, kind);
    }
  }
  return { handlers, failureNotices };
}

export const loadHandlers = async () => (await loadRegistry()).handlers;
