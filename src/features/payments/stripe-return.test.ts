import { afterEach, expect, it, vi } from "vitest";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("stripe", () => ({ default: class {
  checkout = { sessions: { create } };
} }));
vi.mock("@/lib/adapters/resolver", () => ({ trackExternalCall: (call: () => unknown) => call() }));

import { stripeSandbox } from "./adapters/stripe";

afterEach(() => { vi.unstubAllEnvs(); create.mockReset(); });

it("uses the reserved buyer site and a same-site landing for both Stripe redirects", async () => {
  const orderId = "11111111-1111-4111-8111-111111111111";
  const reservationId = "22222222-2222-4222-8222-222222222222";
  const returnOrigin = "https://buyer.example.invalid";
  vi.stubEnv("TARGET_KIND", "manual-test");
  vi.stubEnv("VERCEL_URL", "fixture-deployment.vercel.app");
  vi.stubEnv("STRIPE_SECRET_KEY", ["sk", "test", "fixture"].join("_"));
  create.mockResolvedValue({ id: "cs_test_fixture", livemode: false, mode: "payment", payment_status: "unpaid", status: "open",
    url: null, metadata: { reservationId }, client_reference_id: orderId, amount_total: 3200, currency: "usd" });
  const input = { orderId, reservationId, region: "us" as const, amount: 3200, currency: "USD", idempotencyKey: reservationId, returnOrigin };
  await stripeSandbox.createIntent(input);
  const resolved = returnOrigin + "/us/pay/return?orderId=" + orderId;
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ success_url: resolved, cancel_url: resolved }), { idempotencyKey: reservationId });
});
