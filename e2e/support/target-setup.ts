import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { request } from "@playwright/test";
import { acceptanceCookie, maxTokenSeconds } from "../../src/lib/acceptance/token";
import { assertMockApplication, assertTarget, type Deployment } from "./assert-target";
import { bypassStatePath } from "./bypass-state";

type State = { cookies: Array<Record<string, unknown>>; origins: unknown[] };

export default async function setup() {
  const evidence: Deployment | undefined = process.env.CI
    ? JSON.parse(readFileSync("deployment-evidence.json", "utf8"))
    : undefined;
  const baseURL = assertTarget(process.env, evidence);
  await assertMockApplication(baseURL, process.env);
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const token = process.env.ACCEPTANCE_TOKEN;
  if (!secret && !token) return;
  let state: State = { cookies: [], origins: [] };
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
      state = (await context.storageState()) as State;
    } finally {
      await context.dispose();
    }
  }
  if (token) {
    // The scoped fixture token travels the same way: as a cookie in the runner-local state file, never in
    // the config or a report. The application reads it from this cookie only.
    const url = new URL(baseURL);
    state.cookies.push({
      name: acceptanceCookie, value: token, domain: url.hostname, path: "/", httpOnly: true,
      secure: url.protocol === "https:", sameSite: "Lax", expires: Math.floor(Date.now() / 1000) + maxTokenSeconds,
    });
  }
  await writeFile(bypassStatePath, JSON.stringify(state), { mode: 0o600 });
}
