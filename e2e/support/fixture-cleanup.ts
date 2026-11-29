export const fixturePaths = {
  storefront: "/cn/contact/acceptance",
  customize: "/api/customize/acceptance",
  "content-library": "/api/admin/library/acceptance",
  checkout: "/api/orders/acceptance",
  "ig-drafts": "/api/admin/instagram/acceptance",
  payments: "/api/payments/acceptance",
  admin: "/api/admin/orders/acceptance",
  "rice-points": "/api/rice/acceptance",
} as const;

export type FixtureModule = keyof typeof fixturePaths;
export type CleanupIdentity = { runId: string; owner: string; expiresAt: string; origin: string };

type CleanupRequest = {
  delete(path: string, options: { data: CleanupIdentity & { expiredOnly: boolean }; maxRedirects: 0 }): Promise<{ status(): number }>;
};

const uuid = "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}";
const syntheticRun = new RegExp("^e2e-" + uuid + "$");
const syntheticOwner = new RegExp("^fixture-" + uuid + "$");

export function validateCleanup(target: string, identity: CleanupIdentity) {
  if (identity.origin !== target || !syntheticRun.test(identity.runId) ||
      !syntheticOwner.test(identity.owner) || !Number.isFinite(Date.parse(identity.expiresAt))) {
    throw new Error("Cleanup requires the original synthetic namespace and its exact test origin.");
  }
}

export async function cleanupFixture(request: CleanupRequest, target: string, module: FixtureModule, identity: CleanupIdentity, expiredOnly: boolean) {
  validateCleanup(target, identity);
  const response = await request.delete(target + fixturePaths[module], { data: { ...identity, expiredOnly }, maxRedirects: 0 });
  if (response.status() !== 204) throw new Error("Synthetic fixture cleanup returned " + response.status() + ".");
}

