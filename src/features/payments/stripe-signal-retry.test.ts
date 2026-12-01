import { expect, it, vi } from "vitest";

const { query, recordOrderSignal } = vi.hoisted(() => ({ query: vi.fn(), recordOrderSignal: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/features/checkout", () => ({ recordOrderSignal }));
vi.mock("@/lib/adapters/resolver", () => ({ resolveAdapter: vi.fn() }));
vi.mock("./store", () => ({
  minute: 60_000,
  moduleId: "payments",
  system: { kind: "system" },
  withDatabase: (_actor: unknown, operation: (db: { query: typeof query }) => unknown) => operation({ query }),
}));

import { reconcileCard } from "./card";

it.each(["reservation-scoped", "legacy"])("retries an archived Stripe observation with a %s task key", async (format) => {
  const orderId = "11111111-1111-4111-8111-111111111111";
  const reservationId = "22222222-2222-4222-8222-222222222222";
  const since = new Date("2026-01-05T00:30:00Z");
  const task = format === "legacy" ? "payments.reconcile:" + orderId :
    ["payments.reconcile", reservationId, 0, orderId].join(":");
  query.mockImplementation(async (sql: string) => ({
    rows: sql.includes("stripe_attempt_history") ? [{ paid_unconfirmed_since: since }] : [],
  }));
  recordOrderSignal.mockReset().mockRejectedValueOnce(new Error("Signal store unavailable")).mockResolvedValue(undefined);
  await expect(reconcileCard(task)).rejects.toThrow("Signal store unavailable");
  await expect(reconcileCard(task)).resolves.toBeUndefined();
  expect(recordOrderSignal.mock.calls).toEqual([
    [orderId, "paid_unconfirmed", since],
    [orderId, "paid_unconfirmed", since],
  ]);
});
