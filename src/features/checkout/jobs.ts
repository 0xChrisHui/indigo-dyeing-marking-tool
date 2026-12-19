import { z } from "zod";
import { withDatabase } from "@/lib/db/server";
import { orderStatus } from "@/lib/contracts";
import type { Job, JobHandlers } from "@/lib/jobs/types";
import { audit, deadlineJobs, deadlineKey, mockEmail, system } from "./store";

const deadlineOrder = z.object({
  id: z.uuid(), status: orderStatus, is_test: z.boolean(), acceptance_run: z.string().nullable(),
});

async function deadline(job: Job) {
  const id = z.uuid().parse(job.idempotencyKey.split(":").at(-1));
  await withDatabase(system, async (db) => {
    const order = await db.query("select id, status, is_test, acceptance_run from orders where id = $1 for update", [id]);
    if (!order.rows[0]) return;
    const row = deadlineOrder.parse(order.rows[0]);
    if (deadlineKey(row, job.type) !== job.idempotencyKey) throw new Error("Invalid order deadline.");
    if (row.is_test) return;
    const reviewLate = job.type === deadlineJobs[0] && ["paid", "maker_review"].includes(row.status);
    const shipmentLate = job.type === deadlineJobs[1] && ["paid", "maker_review", "in_production"].includes(row.status);
    if (!reviewLate && !shipmentLate) return;
    const kind = reviewLate ? "maker_review_overdue" : "order_overdue";
    const event = await db.query(`
      insert into notifications_outbox (kind, severity, task_id, order_id, summary, deduplication_key)
      values ($1, 'warning', $2, $3, 'Order deadline missed.', $4)
      on conflict (deduplication_key) do nothing returning id
    `, [kind, job.id, id, job.idempotencyKey]);
    if (event.rowCount) {
      const now = new Date();
      await audit(db, kind, id, now);
      if (shipmentLate) await mockEmail(db, id, "order_delayed", now);
    }
  });
}

export const jobs: JobHandlers = {
  [deadlineJobs[0]]: deadline,
  [deadlineJobs[1]]: deadline,
};
