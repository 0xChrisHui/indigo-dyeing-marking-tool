import { expect, it, vi } from "vitest";
import { jobs } from "./jobs";

const query = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/server", () => ({
  withDatabase: (_actor: unknown, operation: (db: { query: typeof query }) => unknown) => operation({ query }),
}));

it("handles a deadline using only the order ID, state, test flag and run", async () => {
  const id = "10000000-0000-4000-8000-000000000001";
  const run = "checkout-synthetic-run";
  const job = {
    id, type: "checkout.overdue", idempotencyKey: run + ":checkout.overdue:" + id, attempts: 1,
  };
  query.mockImplementation(async (sql: string) => {
    if (sql.includes("from orders")) {
      return { rows: [{ id, status: "in_production", is_test: false, acceptance_run: run }] };
    }
    return { rowCount: 1 };
  });

  await jobs["checkout.overdue"]?.(job);

  expect(query).toHaveBeenCalledWith(
    "select id, status, is_test, acceptance_run from orders where id = $1 for update", [id],
  );
  expect(query).toHaveBeenCalledWith(expect.stringContaining("insert into notifications_outbox"),
    ["order_overdue", id, id, job.idempotencyKey]);
  expect(query).toHaveBeenCalledWith(expect.stringContaining("insert into notifications_outbox"),
    ["order_delayed", id, "order_delayed:" + id, expect.any(Date)]);
});
