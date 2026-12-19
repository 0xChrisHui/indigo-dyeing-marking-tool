import "server-only";
import { createHash } from "node:crypto";
import { mock as adminMock } from "./admin-auth/mock";
import { mockChainVerifier } from "./chain-verifier/mock";
import { adapterNames, adapterMode, assertSafety, assertTestChain, productionAdapter, type AdapterName } from "./config";
import { reserveQuota, type MeteredAdapter } from "../limits";
import { withDatabase } from "../db/server";
import type { Adapters, Intent } from "./types";

const fixtureId = (value: string) => "fixture-" + createHash("sha256").update(value).digest("hex").slice(0, 24);
const intent = (key: string): Intent => ({ id: fixtureId(key), status: "pending" });
async function mockDelivery(id: string, kind: string, summary: string) {
  if (process.env.DATABASE_URL && process.env.TARGET_KIND === "test") {
    await withDatabase({ kind: "system" }, (db) => db.query(`
      insert into notifications_outbox (kind, severity, summary, deduplication_key)
      values ($1, 'info', $2, $3) on conflict (deduplication_key) do nothing
    `, [kind, summary, id]));
  }
  return id;
}

const mocks: Adapters = {
  "payments-intl": { async createIntent(input) { return intent(input.idempotencyKey); }, async lookupIntent() { return null; } },
  "payments-crypto": { async selectNetwork(chain) { assertTestChain(chain, process.env); return chain; } },
  "chain-verifier": mockChainVerifier(),
  "rice-points": { async createIntent(input) { return intent(input.idempotencyKey); }, async lookupIntent() { return null; } },
  "image-gen": { async generate() { return { imageRoute: "/fixtures/content-library/rings-sample.jpg" }; } },
  moderation: { async review(uploadId) { return { uploadId, verdict: "pass", reasons: [] }; } },
  email: { async send(input) { return mockDelivery(fixtureId("email:" + input.idempotencyKey), "mock_email", "Mock recipient: ***"); } },
  notify: { async send(input) { return mockDelivery(fixtureId("notify:" + (input.taskId ?? input.kind)), "mock_notification", "Mock recipient: ***"); } },
  instagram: { async createDraft(sampleId) { return fixtureId(sampleId); } },
  geo: { async country(request) { return request.headers.get("x-vercel-ip-country"); } },
  llm: { async complete() { return "Example draft"; } },
  "admin-auth": adminMock,
};

type Installations = { [Name in AdapterName]?: () => Promise<Adapters[Name] | null> };
const sandbox: Installations = {
  "payments-intl": async () => (await import("@/features/payments/adapters/sandbox")).sandboxAdapters["payments-intl"] ?? null,
  "payments-crypto": async () => (await import("@/features/payments/adapters/sandbox")).sandboxAdapters["payments-crypto"] ?? null,
  "chain-verifier": async () => (await import("@/features/payments/adapters/sandbox")).sandboxAdapters["chain-verifier"] ?? null,
  "rice-points": async () => (await import("@/features/rice-points/adapters/sandbox")).sandboxAdapters["rice-points"] ?? null,
  "image-gen": async () => (await import("@/features/content-library/adapters/sandbox")).sandboxAdapters["image-gen"] ?? null,
  "moderation": async () => (await import("@/features/customize/adapters/sandbox")).sandboxAdapters["moderation"] ?? null,
  "email": async () => (await import("@/features/checkout/adapters/sandbox")).sandboxAdapters["email"] ?? null,
  "notify": async () => (await import("@/features/admin/adapters/sandbox")).sandboxAdapters["notify"] ?? null,
  "instagram": async () => (await import("@/features/ig-drafts/adapters/sandbox")).sandboxAdapters["instagram"] ?? null,
  "geo": async () => (await import("@/features/storefront/adapters/sandbox")).sandboxAdapters["geo"] ?? null,
  "llm": async () => (await import("@/features/content-library/adapters/sandbox")).sandboxAdapters["llm"] ?? null,
  "admin-auth": async () => {
    if (process.env.ADMIN_AUTH_PROVIDER === "semi" && ["SEMI_ISSUER", "SEMI_CLIENT_ID", "SEMI_CLIENT_SECRET", "SEMI_REDIRECT_URI"].every((name) => Boolean(process.env[name]))) return (await import("@/features/admin/adapters/auth-semi")).semi;
    if (process.env.ADMIN_AUTH_PROVIDER === "neon" && process.env.NEON_AUTH_BASE_URL) return (await import("@/features/admin/adapters/auth-neon")).neon;
    return null;
  },
};

export async function resolveAdapter<Name extends AdapterName>(name: Name) {
  assertSafety(process.env);
  const load = adapterMode(name, process.env) === "sandbox" ? sandbox[name] : undefined;
  const implementation = await load?.();
  if (implementation) return { mode: "sandbox" as const, implementation };
  return { mode: "mock" as const, implementation: mocks[name] };
}

let realCalls = 0;
const metered: readonly MeteredAdapter[] = ["image-gen", "llm", "moderation", "instagram"];

function isMetered(name: AdapterName): name is MeteredAdapter {
  return metered.some((adapter) => adapter === name);
}

export async function trackExternalCall<T>(operation: () => Promise<T>, name?: AdapterName): Promise<T> {
  const production = name !== undefined && productionAdapter(name, process.env);
  if (!production && (process.env.TARGET_KIND !== "manual-test" || process.env.VERCEL_ENV === "production")) {
    throw new Error("Real external calls are allowed only in the manual test target.");
  }
  realCalls += 1;
  return operation();
}

export async function externalFetch(name: AdapterName, url: URL, approvedOrigin: string, init?: RequestInit, estimatedCents?: number): Promise<Response> {
  if (adapterMode(name, process.env) !== "sandbox" || (await resolveAdapter(name)).mode !== "sandbox") {
    throw new Error("External calls require an installed sandbox adapter on the manual test target.");
  }
  if (url.protocol !== "https:" || !approvedOrigin || url.origin !== approvedOrigin || url.username || url.password) {
    throw new Error("Select an approved HTTPS sandbox origin.");
  }
  if (isMetered(name) && (estimatedCents === undefined || !await reserveQuota(name, estimatedCents))) {
    throw new Error("No approved adapter quota remains for this call.");
  }
  return trackExternalCall(() => fetch(url, { ...init, redirect: "error", signal: init?.signal ?? AbortSignal.timeout(10_000) }), name);
}

export async function adapterDiagnostics() {
  const modes = await Promise.all(adapterNames.map(async (name) => [name, (await resolveAdapter(name)).mode] as const));
  return { modes: Object.fromEntries(modes), realCalls };
}
