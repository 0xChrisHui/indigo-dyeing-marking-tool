import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { query, withDatabase } = vi.hoisted(() => {
  const query = vi.fn<(statement: string, values: unknown[]) => Promise<{ rows: unknown[] }>>();
  return {
    query,
    withDatabase: vi.fn(async (_actor: unknown, run: (client: { query: typeof query }) => Promise<unknown>) => run({ query })),
  };
});
vi.mock("@/lib/db/server", () => ({ withDatabase }));

import { clearOrderSignal, listOrderSignals, recordOrderSignal } from "./signals";

const order = "11111111-1111-4111-8111-111111111111";
const since = new Date("2026-01-05T00:00:00Z");

beforeEach(() => {
  query.mockReset().mockResolvedValue({ rows: [] });
  withDatabase.mockClear();
});

describe("order signals", () => {
  it("records as the system actor and keeps the earliest start for a repeated signal", async () => {
    await recordOrderSignal(order, "paid_unconfirmed", since);
    expect(withDatabase).toHaveBeenCalledWith({ kind: "system" }, expect.any(Function));
    const [statement, values] = query.mock.calls[0] ?? [];
    expect(statement).toMatch(/insert into order_signals \(order_id, kind, since\) values \(\$1, \$2, \$3\)/);
    expect(statement).toMatch(/on conflict \(order_id, kind\) do nothing/);
    expect(values).toEqual([order, "paid_unconfirmed", since]);
  });

  it("refuses a malformed order id, an unknown kind and an invalid time before touching the database", async () => {
    await expect(recordOrderSignal("not-a-uuid", "paid_unconfirmed", since)).rejects.toThrow();
    await expect(recordOrderSignal(order, "other" as never, since)).rejects.toThrow();
    await expect(recordOrderSignal(order, "paid_unconfirmed", new Date("invalid"))).rejects.toThrow();
    expect(withDatabase).not.toHaveBeenCalled();
  });

  it("lists only the order, the kind and the start, oldest first", async () => {
    query.mockResolvedValue({ rows: [{ order_id: order, kind: "paid_unconfirmed", since }] });
    await expect(listOrderSignals("paid_unconfirmed")).resolves.toEqual([{ orderId: order, kind: "paid_unconfirmed", since }]);
    const [statement, values] = query.mock.calls[0] ?? [];
    expect(statement).toMatch(/select order_id, kind, since from order_signals where kind = \$1 order by since, order_id/);
    expect(values).toEqual(["paid_unconfirmed"]);
    expect(String(statement)).not.toMatch(/orders|address|email|payment/);
  });

  it("rejects a row that does not have the expected shape", async () => {
    query.mockResolvedValue({ rows: [{ order_id: "x", kind: "paid_unconfirmed", since }] });
    await expect(listOrderSignals("paid_unconfirmed")).rejects.toThrow();
  });

  it("clears one signal by order and kind", async () => {
    await clearOrderSignal(order, "paid_unconfirmed");
    const [statement, values] = query.mock.calls[0] ?? [];
    expect(statement).toMatch(/delete from order_signals where order_id = \$1 and kind = \$2/);
    expect(values).toEqual([order, "paid_unconfirmed"]);
    await expect(clearOrderSignal("nope", "paid_unconfirmed")).rejects.toThrow();
  });
});
