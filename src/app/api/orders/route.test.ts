import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { after } from "next/server";
import { resolveAdapter } from "@/lib/adapters/resolver";
import { placeOrder } from "@/features/checkout/orders";
import { currentSession } from "@/features/checkout/session";
import { POST } from "./route";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/adapters/resolver", () => ({ resolveAdapter: vi.fn() }));
vi.mock("@/lib/limits", () => ({ rateLimit: async () => true }));
vi.mock("@/lib/routing", () => ({ clientIp: () => "fixture" }));
vi.mock("@/features/checkout/orders", () => ({ placeOrder: vi.fn() }));
vi.mock("@/features/checkout/session", () => ({ available: () => true, currentSession: vi.fn() }));
vi.mock("@/features/customize/http", () => ({
  sameSite: () => true,
  readJson: (request: Request) => request.json(),
  privateJson: (value: unknown, status: number) => Response.json(value, { status }),
}));

const order = {
  id: "00000000-0000-4000-8000-000000000001", region: "us" as const, state: "pending_payment" as const,
  version: 1, isTest: false, expectedShipAt: null, cnDestination: undefined, refundBasisPoints: undefined,
  carrier: null, trackingNumber: null,
};
const email = "maintainer@example.invalid";
const send = vi.fn();

function submit() {
  return POST(new Request("https://checkout.example.invalid/api/orders", {
    method: "POST",
    body: JSON.stringify({
      cartId: order.id, previewId: order.id, country: "US", product: "scarf", size: "standard", quantity: 1,
      confirmations: [true, true, true], email,
    }),
  }));
}

beforeEach(() => {
  vi.stubEnv("TARGET_KIND", "manual-test");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("ADAPTER_EMAIL", "sandbox");
  vi.mocked(currentSession).mockResolvedValue({ owner: "guest" });
  vi.mocked(placeOrder).mockResolvedValue({ order, status: 201 });
  vi.mocked(resolveAdapter<"email">).mockResolvedValue({ mode: "sandbox", implementation: { send } });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

it("attempts delivery after creating an order and preserves checkout success if delivery fails", async () => {
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  send.mockRejectedValueOnce(new Error("private provider detail"));
  const response = await submit();
  expect(response.status).toBe(201);
  expect(await response.json()).not.toHaveProperty("recipient");
  expect(send).not.toHaveBeenCalled();
  const callback = vi.mocked(after).mock.calls[0]?.[0];
  expect(callback).toBeTypeOf("function");
  if (typeof callback !== "function") throw new Error("Expected a post-response delivery callback.");
  await callback();
  expect(warning).toHaveBeenCalledExactlyOnceWith("Order confirmation email could not be sent.");
  expect(send).toHaveBeenCalledExactlyOnceWith({
    recipient: email, template: "order_confirmation", idempotencyKey: "order_confirmation:" + order.id,
    lookup: { region: order.region, orderId: order.id },
  });
});

it("does not send a second confirmation on a repeated submission", async () => {
  vi.mocked(placeOrder).mockResolvedValue({ order, status: 200 });
  expect((await submit()).status).toBe(200);
  expect(after).not.toHaveBeenCalled();
});

it("does not schedule delivery for synthetic or automated checkout", async () => {
  vi.mocked(currentSession).mockResolvedValue({
    owner: "guest", synthetic: true, run: { runId: "fixture-run", owner: "guest" },
  });
  expect((await submit()).status).toBe(201);
  vi.mocked(currentSession).mockResolvedValue({ owner: "guest" });
  vi.stubEnv("TARGET_KIND", "test");
  expect((await submit()).status).toBe(201);
  expect(after).not.toHaveBeenCalled();
});

it("keeps the order confirmation record as the only Mock delivery when sandbox configuration is missing", async () => {
  vi.mocked(resolveAdapter<"email">).mockResolvedValue({ mode: "mock", implementation: { send } });
  expect((await submit()).status).toBe(201);
  const callback = vi.mocked(after).mock.calls[0]?.[0];
  if (typeof callback !== "function") throw new Error("Expected a post-response delivery callback.");
  await callback();
  expect(send).not.toHaveBeenCalled();
});
