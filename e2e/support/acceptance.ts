import { mkdir, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect, test as base, type APIRequestContext, type APIResponse, type Page } from "@playwright/test";
import { assertMockApplication } from "./assert-target.ts";
import { delivered } from "./delivered.ts";
import { labels } from "./labels.ts";
import { cleanupFixture, fixturePaths, type CleanupIdentity, type FixtureModule } from "./fixture-cleanup.ts";

export const fixedTime = "2026-01-05T00:00:00.000Z";
export const later = (minutes: number) => new Date(Date.parse(fixedTime) + minutes * 60_000).toISOString();
export const regions = ["eu", "us", "latam", "me", "cn", "global"] as const;

export function names(key: keyof typeof labels, language: "en" | "zh" = "en"): string[] {
  return labels[key][language].split(" / ");
}

export function acceptance(module: string, cases: () => void) {
  base.describe(module, () => {
    base.beforeEach(({}, info) => {
      info.skip(!delivered(module), "Module delivery flag is false");
    });
    cases();
  });
}

export async function json<T>(response: APIResponse, status = 200): Promise<T> {
  expect(response.status()).toBe(status);
  return response.json() as Promise<T>;
}

export async function open(page: Page, path: string) {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(200);
}

export type Actor = "admin" | "maker-a" | "maker-b" | "buyer-a" | "buyer-b" | "guest";
type FixtureSeed = { ids: Record<string, string>; resources: { database: string; blob: string } };
type Controls = {
  clock?: string;
  fault?: { adapter: string; mode: string };
  runJobs?: string;
};

export class AcceptanceFixture {
  readonly ids: Record<string, string>;

  constructor(
    readonly request: APIRequestContext,
    readonly path: string,
    readonly identity: CleanupIdentity,
    seed: FixtureSeed,
  ) {
    this.ids = seed.ids;
  }

  id(key: string): string {
    const id = this.ids[key];
    expect(id, "Missing seeded fixture ID " + key).toBeTruthy();
    return id ?? "";
  }

  get headers() {
    return { "x-acceptance-run": this.identity.runId, "x-acceptance-owner": this.identity.owner };
  }

  async state<T>() {
    return json<T>(await this.request.get(this.path, { headers: this.headers, maxRedirects: 0 }));
  }

  async control(data: Controls) {
    expect((await this.request.patch(this.path, { headers: this.headers, data, maxRedirects: 0 })).status()).toBe(204);
  }

  async signIn(request: APIRequestContext, actor: Actor) {
    expect((await request.post(this.path + "/session", {
      headers: this.headers, data: { actor }, maxRedirects: 0,
    })).status()).toBe(204);
  }
}

type Seed = (input?: Record<string, unknown>) => Promise<AcceptanceFixture>;

export function moduleTest(module: FixtureModule) {
  return base.extend<{ seed: Seed }>({
    seed: async ({ request, baseURL }, provide) => {
      const origin = new URL(baseURL ?? "").origin;
      const path = fixturePaths[module];
      const namespaces: CleanupIdentity[] = [];
      const receiptPath = (id: string) => "local/acceptance-runs/" + module + "-" + id + ".json";
      await provide(async (input = {}) => {
        await assertMockApplication(origin, process.env);
        const identity = {
          runId: "e2e-" + randomUUID(),
          owner: "fixture-" + randomUUID(),
          expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
          origin,
        };
        // Register before seeding so teardown also handles partial or interrupted writes.
        await mkdir("local/acceptance-runs", { recursive: true, mode: 0o700 });
        await writeFile(receiptPath(identity.runId), JSON.stringify([identity]), { mode: 0o600, flag: "wx" });
        namespaces.push(identity);
        const response = await request.post(path, { data: { ...identity, clock: fixedTime, input }, maxRedirects: 0 });
        const seed = await json<FixtureSeed>(response, 201);
        expect(seed.resources.database).toBeTruthy();
        expect(seed.resources.blob).toBeTruthy();
        return new AcceptanceFixture(request, path, identity, seed);
      });
      const cleanup = await Promise.allSettled(namespaces.map(async (identity) => {
        await cleanupFixture(request, origin, module, identity, false);
        await rm(receiptPath(identity.runId), { force: true });
      }));
      const failed = cleanup.flatMap((result, index) => result.status === "rejected" ? [namespaces[index]?.runId] : []);
      expect(failed, "Synthetic namespaces needing cleanup on " + module).toEqual([]);
      if (namespaces.length > 0) await assertMockApplication(origin, process.env);
    },
  });
}
