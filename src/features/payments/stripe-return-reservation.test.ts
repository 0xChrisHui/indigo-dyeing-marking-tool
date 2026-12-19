import { afterEach, expect, it, vi } from "vitest";

const { query, createIntent, resolveAdapter, lockOrder } = vi.hoisted(() => ({
  query: vi.fn(), createIntent: vi.fn(), resolveAdapter: vi.fn(), lockOrder: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/features/checkout", () => ({ recordOrderSignal: vi.fn() }));
vi.mock("@/lib/adapters/resolver", () => ({ resolveAdapter }));
vi.mock("./store", () => ({
  minute: 60_000,
  moduleId: "payments",
  system: { kind: "system" },
  withDatabase: (_actor: unknown, operation: (db: { query: typeof query }) => unknown) => operation({ query }),
  lockOrder,
  fixture: vi.fn().mockResolvedValue(null),
  expiredStripe: (row: { method?: string; status?: string } | null) => row?.method === "stripe" && row.status === "expired",
}));

import type { Order } from "@/lib/contracts";
import { startCard } from "./card";
import type { AttemptRow } from "./model";

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

it("persists the first approved return origin and reuses it after a lost Stripe response", async () => {
  const firstOrigin = "https://buyer.example.invalid";
  const secondOrigin = "https://other.example.invalid";
  const orderId = "11111111-1111-4111-8111-111111111111";
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("TARGET_KIND", "manual-test");
  vi.stubEnv("VERCEL_URL", "fixture-deployment.vercel.app");
  vi.stubEnv("STRIPE_CHECKOUT_ORIGINS", firstOrigin + "," + secondOrigin);
  const request = (origin: string) => new Request(origin + "/api/payments/stripe/intents", {
    method: "POST", headers: { origin, host: new URL(origin).host, "sec-fetch-site": "same-origin" },
  });
  const order = { orderId, shipping: { region: "us" }, totals: { baseUSD: 3200 } } as Order;
  lockOrder.mockResolvedValue({ id: orderId, status: "pending_payment", acceptance_run: null });
  resolveAdapter.mockResolvedValue({ mode: "sandbox", implementation: { createIntent } });

  let attempt: AttemptRow | null = null;
  query.mockImplementation(async (sql: string, params?: unknown[]) => {
    if (sql.includes("select * from payments")) return { rows: attempt ? [attempt] : [] };
    if (sql.includes("select 1 from crypto_quotes")) return { rowCount: 0 };
    if (sql.includes("insert into payments")) {
      expect(sql).toContain("stripe_return_origin");
      expect(params?.[6]).toBe(firstOrigin);
      attempt = { order_id: orderId, reservation_id: params?.[4] as string, method: "stripe", provider_id: null,
        checkout_url: null, amount: 3200, currency: "USD", status: "creating", exception_code: null,
        created_at: params?.[3] as Date, stripe_idempotency_key: params?.[5] as string, stripe_return_origin: params?.[6] as string };
      return { rows: [attempt] };
    }
    if (sql.includes("update payments set provider_id")) {
      if (!attempt) throw new Error("Missing reservation");
      attempt = { ...attempt, provider_id: params?.[1] as string, checkout_url: params?.[2] as string, status: "pending" };
      return { rowCount: 1 };
    }
    if (sql.includes("insert into tasks")) return { rowCount: 1 };
    throw new Error("Unexpected payment query");
  });
  createIntent.mockRejectedValueOnce(new Error("Response lost")).mockImplementationOnce(async (input) => ({
    id: "cs_test_fixture", orderId, reservationId: input.reservationId, amount: 3200, currency: "USD",
    checkoutUrl: "https://checkout.example.invalid/session", status: "pending",
  }));

  expect((await startCard(order, request(firstOrigin))).status).toBe(503);
  expect((await startCard(order, request(secondOrigin))).status).toBe(201);
  expect(createIntent).toHaveBeenCalledTimes(2);
  expect(createIntent.mock.calls[0]?.[0]).toEqual(createIntent.mock.calls[1]?.[0]);
  expect(createIntent.mock.calls[1]?.[0]).toMatchObject({ returnOrigin: firstOrigin });
});
