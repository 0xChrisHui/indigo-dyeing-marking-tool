import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { begin, complete } from "./flow";

const cookies = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => cookies }));
vi.mock("@/lib/db/server", () => ({ withDatabase: vi.fn() }));

const publicOrigin = "https://example.test";
const previewHost = "manual-branch.vercel.app";
const relaySecret = "relay-fixture-only";

beforeEach(() => {
  vi.stubEnv("TARGET_KIND", "manual-test");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_BRANCH_URL", previewHost);
  vi.stubEnv("ADAPTER_ADMIN_AUTH", "sandbox");
  vi.stubEnv("ADMIN_AUTH_PROVIDER", "semi");
  vi.stubEnv("SEMI_ISSUER", "https://issuer.example.test");
  vi.stubEnv("SEMI_FRONTEND_URL", "https://login.example.test");
  vi.stubEnv("SEMI_REDIRECT_URI", publicOrigin + "/auth/semi/callback");
  vi.stubEnv("SEMI_CLIENT_ID", "fixture-client");
  vi.stubEnv("SEMI_CLIENT_SECRET", "fixture-only");
  vi.stubEnv("EDGE_PROXY_SECRET", relaySecret);
});

afterEach(() => vi.unstubAllEnvs());

function request(origin: string, route: string, secret?: string) {
  const headers = new Headers({ host: new URL(origin).host, "x-forwarded-host": new URL(origin).host });
  if (secret) headers.set("x-edge-secret", secret);
  return new Request(origin + route, { headers });
}

const startPath = "/auth/semi/start";
const callbackPath = "/auth/semi/callback?state=" + "s".repeat(43) + "&code=fixture";

test.each([
  ["public domain", publicOrigin, undefined],
  ["trusted relay", "https://" + previewHost, relaySecret],
])("starts OAuth using the configured public callback from the %s", async (_name, origin, secret) => {
  const result = await begin(request(origin, startPath, secret));
  expect(result.origin + result.pathname).toBe("https://login.example.test/oauth/authorize");
  expect(result.searchParams.get("redirect_uri")).toBe(publicOrigin + "/auth/semi/callback");
  expect(result.searchParams.get("code_challenge_method")).toBe("S256");
});

test("checks the browser binding after accepting the trusted relay callback origin", async () => {
  await expect(complete(request("https://" + previewHost, callbackPath, relaySecret))).rejects.toMatchObject({ status: 400 });
});

test.each([
  ["an unsigned preview", "https://" + previewHost, undefined],
  ["an invalid edge secret", "https://" + previewHost, "incorrect"],
  ["an unexpected upstream", "https://other-branch.vercel.app", relaySecret],
])("rejects %s on both Semi endpoints", async (_name, origin, secret) => {
  const start = request(origin, startPath, secret);
  start.headers.set("x-forwarded-host", new URL(publicOrigin).host);
  const callback = request(origin, callbackPath, secret);
  callback.headers.set("x-forwarded-host", new URL(publicOrigin).host);
  await expect(begin(start)).rejects.toMatchObject({ status: 404 });
  await expect(complete(callback)).rejects.toMatchObject({ status: 404 });
});
