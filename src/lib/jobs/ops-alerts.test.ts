import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Cold imports of the route graph are slow when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30_000 });

const { query, send, mode } = vi.hoisted(() => ({
  query: vi.fn<(statement: string, values?: unknown[]) => Promise<{ rows: unknown[]; rowCount?: number }>>(),
  send: vi.fn(async (...args: unknown[]) => String(args.length)),
  mode: { value: "sandbox" as "sandbox" | "mock" },
}));
vi.mock("../db/server", () => ({
  withDatabase: async (_actor: unknown, operation: (db: { query: typeof query }) => unknown) => operation({ query }),
}));
vi.mock("../adapters/resolver", async (original) => ({
  ...(await original<typeof import("../adapters/resolver")>()),
  resolveAdapter: async () => ({ mode: mode.value, implementation: { send } }),
}));

const outboxId = "8d6f4f7e-3f0a-4c2b-9d52-1c1d4c1f0a11";
const taskId = "0b6f6f9e-1c4d-4b3e-8a55-6d7d2f3a9c22";

beforeEach(() => { query.mockReset(); send.mockClear(); mode.value = "sandbox"; });
afterEach(() => vi.unstubAllEnvs());

describe("failure alert queue", () => {
  it("creates one delivery task per failed-task notice, keyed by the outbox id, and never for its own failures", async () => {
    query.mockResolvedValue({ rows: [], rowCount: 2 });
    const { queueFailureAlerts, opsAlertType } = await import("./ops-alerts");
    const now = new Date("2026-12-20T00:00:00Z");
    expect(await queueFailureAlerts(now)).toBe(2);
    const [statement, values] = query.mock.calls[0] ?? [];
    expect(values).toEqual([now, opsAlertType, "ops-alert-telegram:"]);
    expect(statement).toContain("on conflict (idempotency_key) do nothing");
    expect(statement).toContain("$3::text || o.id::text");
    expect(statement).toContain("o.severity = 'error'");
    expect(statement).toContain("t.task_type <> $2");
    expect(statement).toContain("t.acceptance_run is null");
    expect(statement).toContain("limit 20");
  });
});

describe("failure alert delivery", () => {
  const row = { task_id: taskId, task_type: "foundation.drill", attempts: 3, kind: "job_failed" };

  it("sends only the task number, type, attempts and kind", async () => {
    query.mockResolvedValue({ rows: [row] });
    const { deliverFailureAlert } = await import("./ops-alerts");
    await deliverFailureAlert({ idempotencyKey: "ops-alert-telegram:" + outboxId });
    expect(query.mock.calls[0]?.[1]).toEqual([outboxId]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ kind: "task_failed", severity: "error", taskId, summary: "type=foundation.drill attempts=3 kind=job_failed" });
  });

  it("cleans odd task types and refuses malformed keys, missing sources and an unavailable channel", async () => {
    const { deliverFailureAlert } = await import("./ops-alerts");
    query.mockResolvedValue({ rows: [{ ...row, task_type: "Buyer@Example.com note", kind: "Job Failed" }] });
    await deliverFailureAlert({ idempotencyKey: "ops-alert-telegram:" + outboxId });
    expect(((send.mock.calls[0] as unknown as [{ summary: string }])[0]).summary).toBe("type=buyer_example.com_note attempts=3 kind=job_failed");
    await expect(deliverFailureAlert({ idempotencyKey: "alerts:" + outboxId })).rejects.toThrow("Invalid alert identifier");
    await expect(deliverFailureAlert({ idempotencyKey: "ops-alert-telegram:not-a-uuid" })).rejects.toThrow("Invalid alert identifier");
    query.mockResolvedValue({ rows: [] });
    await expect(deliverFailureAlert({ idempotencyKey: "ops-alert-telegram:" + outboxId })).rejects.toThrow("gone");
    query.mockResolvedValue({ rows: [row] });
    mode.value = "mock";
    await expect(deliverFailureAlert({ idempotencyKey: "ops-alert-telegram:" + outboxId })).rejects.toThrow("unavailable");
  });
});

describe("Telegram alert text", () => {
  it("allows two shapes and nothing that could carry buyer or request data", async () => {
    const { alertText } = await import("@/features/admin/adapters/sandbox");
    expect(alertText({ kind: "task_failed", severity: "error", taskId, summary: "type=foundation.drill attempts=3 kind=job_failed" }))
      .toBe("Task failed: " + taskId + " (type=foundation.drill attempts=3 kind=job_failed)");
    expect(alertText({ kind: "paid_unconfirmed", severity: "warning", orderId: taskId, summary: "x" })).toBe("Payment awaits confirmation: " + taskId);
    expect(alertText({ kind: "task_failed", severity: "error", taskId, summary: "buyer@example.com" })).toBeNull();
    expect(alertText({ kind: "task_failed", severity: "error", taskId: "not-a-uuid", summary: "type=x" })).toBeNull();
    expect(alertText({ kind: "other", severity: "error", taskId, summary: "type=x" })).toBeNull();
  });

  it("posts to the Bot API from production and refuses any other origin", async () => {
    const env = {
      VERCEL_ENV: "production", TARGET_KIND: "production",
      TELEGRAM_BOT_TOKEN: "123456:" + "a".repeat(30), TELEGRAM_CHAT_ID: "42",
    };
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    vi.stubEnv("TELEGRAM_API_ORIGIN", "https://relay.example/");
    vi.resetModules();
    expect((await import("@/features/admin/adapters/sandbox")).sandboxAdapters).toEqual({});

    vi.stubEnv("TELEGRAM_API_ORIGIN", "https://api.telegram.org/");
    vi.resetModules();
    const fetchMock = vi.fn(async () => Response.json({ ok: true, result: { message_id: 7 } }));
    vi.stubGlobal("fetch", fetchMock);
    const { sandboxAdapters } = await import("@/features/admin/adapters/sandbox");
    const notice = { kind: "task_failed", severity: "error", taskId, summary: "type=foundation.drill attempts=3 kind=job_failed" } as const;
    expect(await sandboxAdapters.notify?.send(notice)).toBe("7");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.origin).toBe("https://api.telegram.org");
    expect(JSON.parse(String(init.body))).toEqual({ chat_id: "42", text: "Task failed: " + taskId + " (type=foundation.drill attempts=3 kind=job_failed)" });
    await expect(sandboxAdapters.notify?.send({ ...notice, summary: "buyer@example.com" })).rejects.toThrow("cannot be delivered");
    vi.unstubAllGlobals();
  });

  it("stays unavailable on automatic previews", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("TARGET_KIND", "test");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123456:" + "a".repeat(30));
    vi.stubEnv("TELEGRAM_CHAT_ID", "42");
    vi.stubEnv("TELEGRAM_API_ORIGIN", "https://api.telegram.org/");
    vi.resetModules();
    expect((await import("@/features/admin/adapters/sandbox")).sandboxAdapters).toEqual({});
  });
});

describe("scheduled entry", () => {
  it("queues alerts, then runs only the operations delivery tasks", async () => {
    vi.resetModules();
    vi.doMock("./runner", () => ({ runJobs: vi.fn(async () => 1) }));
    vi.doMock("./ops-alerts", () => ({ opsAlertType: "ops.alert.deliver", queueFailureAlerts: vi.fn(async () => 2) }));
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("TARGET_KIND", "production");
    vi.stubEnv("CRON_SECRET", "k".repeat(32));
    const { GET } = await import("@/app/api/jobs/cron/route");
    const { runJobs } = await import("./runner");
    const response = await GET(new Request("https://example.test", { headers: { authorization: "Bearer " + "k".repeat(32) } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ queued: 2, claimed: 1 });
    expect(vi.mocked(runJobs).mock.calls[0]?.[1]).toEqual({ types: ["ops.alert.deliver"] });
    vi.doUnmock("./runner");
    vi.doUnmock("./ops-alerts");
  });
});
