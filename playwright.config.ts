import { readFileSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import { assertTarget, type Deployment } from "./e2e/support/assert-target";
import { bypassStatePath } from "./e2e/support/bypass-state";

const evidence: Deployment | undefined = process.env.CI
  ? JSON.parse(readFileSync("deployment-evidence.json", "utf8"))
  : undefined;
const baseURL = assertTarget(process.env, evidence);
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const carriesState = Boolean(bypass || process.env.ACCEPTANCE_TOKEN);

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/support/target-setup.ts",
  workers: 2,
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  metadata: { sha: evidence?.sha ?? "local", deploymentId: String(evidence?.id ?? "local"), adapterMode: "mock" },
  reporter: [["list"], ["html", { open: "never" }], ["json", { outputFile: "test-results/report.json" }]],
  use: {
    baseURL,
    storageState: carriesState ? bypassStatePath : undefined,
    trace: carriesState ? "off" : "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: process.env.BASE_URL ? undefined : {
    command: "corepack pnpm dev --port 3100", url: baseURL, reuseExistingServer: false,
    env: { TARGET_KIND: "test" },
  },
});
