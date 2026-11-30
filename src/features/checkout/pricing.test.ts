import { afterEach, expect, it, vi } from "vitest";
import { fixturePreview, placeOrder } from "./orders";
import { lockQuote } from "./shipping";
import type { Quote } from "./input";

const query = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/server", () => ({
  withDatabase: (_actor: unknown, operation: (db: { query: typeof query }) => unknown) => operation({ query }),
}));
vi.mock("@/features/customize/previews", () => ({
  snapshotForOwner: (_owner: string, id: string) => fixturePreview(id, now),
}));

const id = "10000000-0000-4000-8000-000000000001";
const now = new Date("2026-01-05T00:00:00Z");
const session = { owner: "checkout-buyer" };
const shipping = { region: "us", country: "US", category: "scarf", quantity: 1 } as const;
const input = {
  region: shipping.region, country: shipping.country, product: shipping.category, quantity: shipping.quantity,
  size: "standard", email: "buyer@example.invalid", cartId: id, previewId: id, confirmations: [true, true, true] as [true, true, true],
};
const quote: Quote = {
  region: shipping.region, country: shipping.country, currency: "USD", fx: 6.7, billableGrams: 500, domesticLeg: 149,
  internationalLeg: 900, total: 1049, items: [{ category: shipping.category, weightKg: 0.2 }],
  quotedAt: now.toISOString(), expiresAt: "2026-01-05T00:15:00.000Z",
};

function prepareOrder() {
  vi.stubEnv("JOBS_SHARED_SECRET", "synthetic-checkout-test");
  vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(now);
  query.mockImplementation(async (sql: string, params: unknown[]) => {
    if (sql.includes("join product_prices")) {
      return { rows: [{ category: "scarf", size: "standard", usd_cents: 4000, cny_cents: 28000 }] };
    }
    if (sql.includes("insert into orders")) return { rows: [{
      id, owner_key: session.owner, acceptance_run: null, region_key: "us", status: "pending_payment", version: 1,
      is_test: false, buyer_email: input.email, preview_id: id, preview_snapshot: fixturePreview(id, now),
      confirmations: input.confirmations, shipping: quote, base_usd_cents: params[9], base_cny_cents: null,
      display_currency: "USD", fx: 6.7, cn_destination: null, paid_at: null, promised_ship_by: null,
      carrier: null, tracking_number: null,
    }] };
    return { rows: [] };
  });
  return lockQuote(shipping, quote, undefined, { size: "standard", usd: 2500, cny: 16800 });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  query.mockReset();
});

it("places an order at the signed price after the catalogue price changes", async () => {
  const quoteToken = prepareOrder();
  const result = await placeOrder(session, { ...input, quoteToken });
  expect(result).toMatchObject({ status: 201 });
  const item = query.mock.calls.find(([sql]) => String(sql).includes("insert into order_items"));
  expect(item?.[1]).toEqual([expect.any(String), "scarf", "standard", 1, 2500, null]);
  const order = query.mock.calls.find(([sql]) => String(sql).includes("insert into orders"));
  expect(order?.[1][9]).toBe(3549);
});

it("rejects a signed price when the submitted size differs", async () => {
  const quoteToken = prepareOrder();
  await expect(placeOrder(session, { ...input, size: "large", quoteToken })).resolves.toEqual({ code: "quote_invalid_or_expired" });
});

it("requires a priced quote for an ordinary guest", async () => {
  prepareOrder();
  for (const quoteToken of [undefined, lockQuote(shipping, quote)]) {
    await expect(placeOrder(session, { ...input, quoteToken })).resolves.toEqual({ code: "quote_item_required" });
  }
});
