import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { externalFetch } from "../adapters/resolver";
import { enqueueJob, runJobs } from "./runner";
import type { JobHandler } from "./types";

vi.mock("server-only", () => ({}));

const { query, withDatabase, handlers, failureNotices, fetchProvider } = vi.hoisted(() => {
  const query = vi.fn<(statement: string, values: unknown[]) => Promise<{ rowCount: number; rows: unknown[] }>>();
  return {
    query,
    withDatabase: vi.fn(async (_actor: unknown, run: (client: { query: typeof query }) => Promise<unknown>) => run({ query })),
    handlers: new Map<string, JobHandler>(),
    failureNotices: new Map<string, string>(),
    fetchProvider: vi.fn<typeof fetch>(),
  };
});

vi.mock("../db/server", () => ({ withDatabase }));
vi.mock("./registry", () => ({
  defaultFailureNotice: "job_failed",
  loadRegistry: () => ({ handlers, failureNotices }),
}));
vi.mock("@/features/content-library/adapters/sandbox", () => ({
  sandboxAdapters: { llm: { async complete() { return "fixture"; } } },
}));

const origin = new URL("https://localhost");
const start = new Date("2026-01-05T00:00:00Z");
const month = new Date("2026-01-01T00:00:00Z");
const noRows = { rowCount: 0, rows: [] };
const reserved = { rowCount: 1, rows: [{ hits: 1 }] };

beforeEach(() => {
  query.mockReset().mockResolvedValue(noRows);
  withDatabase.mockClear();
  fetchProvider.mockReset();
  handlers.clear();
  failureNotices.clear();
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("TARGET_KIND", "manual-test");
  vi.stubEnv("ADAPTER_LLM", "sandbox");
  vi.stubEnv("RICE_ASSET_KIND", "demo");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(start);
  vi.stubGlobal("fetch", fetchProvider);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("reserves call and cost quota for each failed attempt and stops after the third", async () => {
  handlers.set("fixture.metered", async () => {
    await externalFetch("llm", origin, origin.origin, undefined, 12);
  });
  fetchProvider.mockRejectedValue(new Error("Synthetic provider failure"));

  const scans = [start, new Date(start.getTime() + 60_000), new Date(start.getTime() + 180_000)];
  for (const [index, now] of scans.entries()) {
    const attempt = index + 1;
    const leaseToken = "fixture-lease-" + attempt;
    query.mockResolvedValueOnce(noRows);
    query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: "fixture-job", type: "fixture.metered", idempotencyKey: "fixture-key", attempts: attempt, leaseToken }],
    });
    query.mockResolvedValueOnce({ ...reserved, rows: [{ hits: attempt }] });
    query.mockResolvedValueOnce(noRows);
    vi.setSystemTime(now);
    await expect(runJobs(now)).resolves.toBe(1);

    const [expire, claim, reserve, finish] = query.mock.calls.slice(-4);
    expect(expire?.[0]).toMatch(/lease_until <= \$1 and attempts >= 3/);
    expect(claim?.[0]).toMatch(/attempts < 3/);
    expect(claim?.[0]).toMatch(/lease_until <= \$1/);
    expect(claim?.[0]).toMatch(/for update skip locked/);
    expect(reserve?.[0]).toMatch(/hits = rate_limits\.hits \+ 1, reserved_cents = rate_limits\.reserved_cents \+ excluded\.reserved_cents/);
    expect(reserve?.[0]).toMatch(/rate_limits\.hits < .*allowance/);
    expect(reserve?.[0]).toMatch(/reserved_cents \+ excluded\.reserved_cents <= .*allowance/);
    expect(reserve?.[1]).toEqual(["quota_llm", month, 12]);
    expect(finish?.[0]).toMatch(/lease_token = \$2 and status = 'running'/);
    expect(finish?.[0]).toMatch(/insert into notifications_outbox/);
    expect(finish?.[1]).toEqual(["fixture-job", leaseToken, attempt < 3 ? "pending" : "failed",
      "handler_failed", new Date(now.getTime() + 60_000 * attempt), "job_failed"]);
  }

  const nextScan = new Date(start.getTime() + 360_000);
  await expect(runJobs(nextScan)).resolves.toBe(0);
  expect(fetchProvider).toHaveBeenCalledTimes(3);
  expect(query.mock.calls.filter(([statement]) => statement.includes("with allowance as"))).toHaveLength(3);
});

it("rejects an over-quota retry before fetch and records a deduplicated failed task and notification", async () => {
  fetchProvider.mockResolvedValue(new Response(null, { status: 503 }));
  query.mockResolvedValueOnce(reserved).mockResolvedValueOnce(noRows).mockResolvedValueOnce(noRows);

  const request = () => externalFetch("llm", origin, origin.origin, undefined, 12);
  await expect(request()).resolves.toHaveProperty("status", 503);
  await expect(request()).rejects.toThrow("No approved adapter quota remains");
  expect(fetchProvider).toHaveBeenCalledOnce();

  const [first, retry, recorded] = query.mock.calls;
  expect(retry).toEqual(first);
  expect(recorded?.[0]).toMatch(/insert into tasks/);
  expect(recorded?.[0]).toMatch(/'foundation.quota', 'quota:' \|\| \$1, 'failed', 'quota_exhausted'/);
  expect(recorded?.[0]).toMatch(/on conflict \(idempotency_key\) do nothing returning id/);
  expect(recorded?.[0]).toMatch(/insert into notifications_outbox/);
  expect(recorded?.[0]).toMatch(/from recorded/);
  expect(recorded?.[1]).toEqual(["llm:" + month.toISOString()]);
  expect(withDatabase).toHaveBeenCalledTimes(2);
});

it("records the failure notice kind a feature registered for its job type", async () => {
  handlers.set("fixture.library", async () => { throw new Error("Synthetic failure"); });
  failureNotices.set("fixture.library", "sample_generation_failed");
  query.mockResolvedValueOnce(noRows);
  query.mockResolvedValueOnce({
    rowCount: 1,
    rows: [{ id: "fixture-job", type: "fixture.library", idempotencyKey: "fixture-key", attempts: 3, leaseToken: "fixture-lease" }],
  });
  query.mockResolvedValueOnce(noRows);

  await expect(runJobs(start)).resolves.toBe(1);
  const [expire, , finish] = query.mock.calls.slice(-3);
  expect(finish?.[1]?.at(-1)).toBe("sample_generation_failed");
  expect(finish?.[0]).toMatch(/select \$6, 'error'/);
  // The lease-expiry path resolves the same kind from the registered map.
  expect(expire?.[0]).toMatch(/coalesce\(\$4::jsonb ->> task_type, 'job_failed'\)/);
  expect(JSON.parse(String(expire?.[1]?.[3]))).toEqual({ "fixture.library": "sample_generation_failed" });
});

it("limits claims to the requested job types and acceptance run", async () => {
  await expect(runJobs(start, { types: ["library.generate"], acceptanceRun: "e2e-fixture-run" })).resolves.toBe(0);
  const [expire, claim] = query.mock.calls.slice(-2);
  for (const call of [expire, claim]) {
    expect(call?.[0]).toMatch(/task_type = any\(\$2\)/);
    expect(call?.[0]).toMatch(/acceptance_run = \$3/);
    expect(call?.[1]?.slice(0, 3)).toEqual([start, ["library.generate"], "e2e-fixture-run"]);
  }
});

it("leaves tasks queued for an acceptance run alone when no run is given", async () => {
  await runJobs(start);
  const [expire, claim] = query.mock.calls.slice(-2);
  for (const call of [expire, claim]) {
    expect(call?.[0]).toMatch(/\$3::text is null and acceptance_run is null/);
    expect(call?.[1]?.slice(0, 3)).toEqual([start, null, null]);
  }
});

it("tags a job with its acceptance run and requires the run id in the idempotency key", async () => {
  await expect(enqueueJob("fixture.job", "plain-key", start, { acceptanceRun: "e2e-run-a" })).rejects.toThrow(/run's id/);
  const first = "e2e-11111111-1111-1111-1111-111111111111";
  const second = "e2e-22222222-2222-2222-2222-222222222222";
  // A key that names two runs could collide with the other run's task, so it is refused too.
  await expect(enqueueJob("fixture.job", first + ":" + second, start, { acceptanceRun: first })).rejects.toThrow(/run's id/);
  expect(query).not.toHaveBeenCalled();
  query.mockResolvedValueOnce(noRows).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: "task-1" }] });
  await expect(enqueueJob("fixture.job", "key-e2e-run-a", start, { acceptanceRun: "e2e-run-a" })).resolves.toBe("task-1");
  expect(query.mock.calls[0]?.[1]).toEqual(["fixture.job", "key-e2e-run-a", start, "e2e-run-a"]);
  query.mockResolvedValueOnce(noRows).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: "task-2" }] });
  await enqueueJob("fixture.job", "any-key", start);
  expect(query.mock.calls[2]?.[1]).toEqual(["fixture.job", "any-key", start, null]);
});
