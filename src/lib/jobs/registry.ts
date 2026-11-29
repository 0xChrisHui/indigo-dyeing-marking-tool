import "server-only";
import type { JobHandler } from "./types";

const loaders = [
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

export async function loadHandlers(): Promise<ReadonlyMap<string, JobHandler>> {
  const registry = new Map<string, JobHandler>();
  for (const feature of await Promise.all(loaders.map((load) => load()))) {
    for (const [name, handler] of Object.entries(feature.jobs)) {
      if (registry.has(name)) throw new Error("Register each job type with exactly one owner.");
      registry.set(name, handler);
    }
  }
  return registry;
}
