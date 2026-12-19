import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { externalFetch } from "@/lib/adapters/resolver";
import { sandboxAdapters } from "./sandbox";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/adapters/resolver", () => ({ externalFetch: vi.fn() }));

const payment = {
  id: "rice-fixture",
  external_order_id: "shop-order",
  point_id: "demo-fixture",
  amount: "10",
};

beforeEach(() => {
  vi.stubEnv("RICE_API_BASE_URL", "https://rice.example.test");
  vi.stubEnv("RICE_CHECKOUT_ORIGIN", "https://rice.example.test");
  vi.stubEnv("RICE_RETURN_URL", "https://shop.example.test/rice/return");
  vi.stubEnv("RICE_POINT_ID", payment.point_id);
  vi.stubEnv("RICE_PAYEE_ACCOUNT_ID", "wallet-fixture");
  vi.stubEnv("RICE_PAYMENT_KEY", "fixture-only");
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

test("reads the provider's wrapped 201 creation body without a payee field", async () => {
  const record = { ...payment, status: "pending", checkout_url: "https://rice.example.test/point-checkout/fixture" };
  vi.mocked(externalFetch).mockResolvedValueOnce(Response.json({ data: record }, { status: 201 }));
  const adapter = sandboxAdapters["rice-points"];
  expect(adapter).toBeDefined();
  await expect(adapter?.createIntent({ orderId: "shop-order", points: 10, idempotencyKey: "shop-order:10" }))
    .resolves.toEqual({ id: payment.id, status: "pending", record });
});

test("reads the provider's wrapped 200 lookup body and preserves the optional payee", async () => {
  const record = { ...payment, status: "succeeded", transaction_id: "transaction", payee_account_id: "wallet-fixture" };
  vi.mocked(externalFetch).mockResolvedValueOnce(Response.json({ data: record }));
  const adapter = sandboxAdapters["rice-points"];
  expect(adapter).toBeDefined();
  await expect(adapter?.lookupIntent(payment.id)).resolves.toEqual({ id: payment.id, status: "paid", record });
});
