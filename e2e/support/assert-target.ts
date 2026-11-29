export type Deployment = { id: string | number; sha: string; origin: string; project: string; environment: string };

export function assertTarget(env: Readonly<Record<string, string | undefined>>, evidence?: Deployment) {
  if (!env.BASE_URL) {
    if (env.CI) throw new Error("Provide BASE_URL from the approved test deployment.");
    return "http://localhost:3100";
  }
  const base = new URL(env.BASE_URL);
  if (base.username || base.password || base.origin !== env.BASE_URL.replace(/\/$/, "")) {
    throw new Error("Provide only the approved deployment origin.");
  }
  if (!env.CI && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)) return base.origin;
  if (!env.CI || base.protocol !== "https:" || !evidence || env.BASE_URL.replace(/\/$/, "") !== evidence.origin ||
    !env.DEPLOYMENT_ID || String(evidence.id) !== env.DEPLOYMENT_ID ||
    !/^[a-f0-9]{40}$/.test(evidence.sha) || evidence.sha !== env.DEPLOYMENT_SHA ||
    !env.TEST_VERCEL_PROJECT_ID || evidence.project !== env.TEST_VERCEL_PROJECT_ID ||
    !env.TEST_VERCEL_DEPLOYMENT_ENV || evidence.environment !== env.TEST_VERCEL_DEPLOYMENT_ENV
  ) throw new Error("Use the immutable approved Preview deployment and matching evidence.");
  return base.origin;
}

export async function assertMockApplication(origin: string, env: Readonly<Record<string, string | undefined>>) {
  const headers: Record<string, string> = env.VERCEL_AUTOMATION_BYPASS_SECRET ? { "x-vercel-protection-bypass": env.VERCEL_AUTOMATION_BYPASS_SECRET } : {};
  const result = await fetch(origin + "/api/health", { headers, redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (!result.ok) throw new Error("Reach the expected app health endpoint before this test.");
  const health: { target?: string; revision?: string; realCalls?: number; modes?: Record<string, string> } = await result.json();
  if (health.target !== "test" || (env.CI && health.revision !== env.DEPLOYMENT_SHA) ||
    health.realCalls !== 0 || Object.keys(health.modes ?? {}).length !== 12 ||
    Object.values(health.modes ?? {}).some((mode) => mode !== "mock")) {
    throw new Error("Select the test deployment at the exact revision, with all adapters mocked.");
  }
  return "mock";
}
