import { readFileSync } from "node:fs";
import { request } from "@playwright/test";
import { assertMockApplication, assertTarget, type Deployment } from "./assert-target";
import { bypassStatePath } from "./bypass-state";

export default async function setup() {
  const evidence: Deployment | undefined = process.env.CI
    ? JSON.parse(readFileSync("deployment-evidence.json", "utf8"))
    : undefined;
  const baseURL = assertTarget(process.env, evidence);
  await assertMockApplication(baseURL, process.env);
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (secret) {
    // Exchange the automation secret for the platform's bypass cookie once. Tests then carry only the
    // cookie file, so the secret never appears in Playwright's resolved config or in any report.
    const context = await request.newContext({
      baseURL,
      extraHTTPHeaders: { "x-vercel-protection-bypass": secret, "x-vercel-set-bypass-cookie": "true" },
    });
    try {
      const response = await context.get("/api/health");
      if (!response.ok()) throw new Error("Reach the deployment application to obtain the bypass cookie.");
      await context.storageState({ path: bypassStatePath });
    } finally {
      await context.dispose();
    }
  }
}
