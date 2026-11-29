import { readFileSync } from "node:fs";
import { request } from "@playwright/test";
import { assertMockApplication, assertTarget, type Deployment } from "./assert-target.ts";
import { cleanupFixture, fixturePaths, validateCleanup, type CleanupIdentity, type FixtureModule } from "./fixture-cleanup.ts";

const [module, manifestPath] = process.argv.slice(2);
if (!module || !Object.hasOwn(fixturePaths, module) || !manifestPath) {
  throw new Error("Usage: node e2e/support/cleanup-fixtures.ts <module> <private-manifest.json>");
}

const evidence: Deployment | undefined = process.env.CI
  ? JSON.parse(readFileSync("deployment-evidence.json", "utf8"))
  : undefined;
const origin = assertTarget(process.env, evidence);
const identities: CleanupIdentity[] = JSON.parse(readFileSync(manifestPath, "utf8"));
for (const identity of identities) validateCleanup(origin, identity);
await assertMockApplication(origin, process.env);

const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const client = await request.newContext({
  timeout: 10_000,
  extraHTTPHeaders: bypass ? { "x-vercel-protection-bypass": bypass } : {},
});
try {
  for (const identity of identities) {
    if (Date.parse(identity.expiresAt) <= Date.now()) {
      await cleanupFixture(client, origin, module as FixtureModule, identity, true);
    }
  }
} finally {
  await client.dispose();
}
