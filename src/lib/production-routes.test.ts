import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false }),
  headers: async () => new Headers(),
}));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => undefined }));

// The controlled launch has no buyers, payments, uploads or fixtures. Every route file must be listed here with what an
// anonymous caller gets in production (no database connected, no cookies); everything not listed must be closed.
const open: Readonly<Record<string, number>> = {
  "api/health GET": 503, // production reports 503 until its own database answers
  "api/ping GET": 200,
  "api/region POST": 400,
  "api/library/samples GET": 400,
  "api/customize/previews GET": 200, // answers an empty state without a session
  "api/rice/quote GET": 400,
  "api/webhooks/stripe POST": 400, // the signature never verifies: no Stripe secret exists in production
  "auth/semi/callback GET": 400,
};
const closed = new Set([401, 403, 404]);

const root = join(process.cwd(), "src/app");
function routes(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return routes(path);
    return name === "route.ts" ? [path] : [];
  });
}
const methods = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("TARGET_KIND", "production");
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "a".repeat(40));
});
afterEach(() => vi.unstubAllEnvs());

it("keeps every route either closed or deliberately open in production", async () => {
  const seen: string[] = [];
  const failures: string[] = [];
  for (const file of routes(root).sort()) {
    const handlers = await import(/* @vite-ignore */ file);
    for (const method of methods) {
      if (typeof handlers[method] !== "function") continue;
      const label = relative(root, file).replaceAll("\\", "/").replace(/\/route\.ts$/, "") + " " + method;
      seen.push(label);
      const request = new Request("https://example.test/x", {
        method, headers: { "content-type": "application/json" }, body: method === "GET" ? undefined : "{}",
      });
      const params = new Proxy({}, { get: () => "x" });
      const status = await Promise.resolve(handlers[method](request, { params: Promise.resolve(params) }))
        .then((response: Response) => response.status, () => 500);
      const allowed = label in open ? status === open[label] : closed.has(status);
      if (!allowed) failures.push(label + " -> " + status);
    }
  }
  expect(failures).toEqual([]);
  // A listed open route that no longer exists is a stale entry.
  expect(Object.keys(open).filter((label) => !seen.includes(label))).toEqual([]);
  expect(seen).toContain("api/jobs/cron GET");
}, 120_000);

it("answers the scheduled entry only to the production bearer secret", async () => {
  const { GET } = await import("@/app/api/jobs/cron/route");
  const call = (headers?: HeadersInit) => GET(new Request("https://example.test/api/jobs/cron", { headers }));
  vi.stubEnv("CRON_SECRET", "s".repeat(32));
  expect((await call()).status).toBe(404);
  expect((await call({ authorization: "Bearer wrong" })).status).toBe(404);
  expect((await call({ authorization: "s".repeat(32) })).status).toBe(404);
  vi.stubEnv("TARGET_KIND", "manual-test");
  expect((await call({ authorization: "Bearer " + "s".repeat(32) })).status).toBe(404);
  vi.stubEnv("TARGET_KIND", "production");
  vi.stubEnv("VERCEL_ENV", "preview");
  expect((await call({ authorization: "Bearer " + "s".repeat(32) })).status).toBe(404);
});
