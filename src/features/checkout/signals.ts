import "server-only";
import { z } from "zod";
import { withDatabase } from "@/lib/db/server";

// Anomaly signals about an order that other modules may read. They carry the order, the kind and the start time and
// nothing else, so a reader (admin's alert job) needs no access to payment details or personal data.
export const signalKind = z.enum(["paid_unconfirmed"]);
export type SignalKind = z.infer<typeof signalKind>;
export type OrderSignal = Readonly<{ orderId: string; kind: SignalKind; since: Date }>;

const system = { kind: "system" } as const;
const signalInput = z.object({ orderId: z.uuid(), kind: signalKind, since: z.date() });
const signalRow = z.object({ order_id: z.uuid(), kind: signalKind, since: z.date() });

// Records that an order shows the anomaly since `since`. Recording the same order and kind again keeps the earliest start.
export async function recordOrderSignal(orderId: string, kind: SignalKind, since: Date): Promise<void> {
  const input = signalInput.parse({ orderId, kind, since });
  await withDatabase(system, (db) => db.query(
    "insert into order_signals (order_id, kind, since) values ($1, $2, $3) on conflict (order_id, kind) do nothing",
    [input.orderId, input.kind, input.since],
  ));
}

// The signals of one kind, oldest first.
export async function listOrderSignals(kind: SignalKind): Promise<OrderSignal[]> {
  const wanted = signalKind.parse(kind);
  const { rows } = await withDatabase(system, (db) => db.query(
    "select order_id, kind, since from order_signals where kind = $1 order by since, order_id", [wanted],
  ));
  return signalRow.array().parse(rows).map((row) => ({ orderId: row.order_id, kind: row.kind, since: row.since }));
}

// Clears a signal once the anomaly is resolved (the payment was confirmed or the order was cancelled).
export async function clearOrderSignal(orderId: string, kind: SignalKind): Promise<void> {
  const input = signalInput.pick({ orderId: true, kind: true }).parse({ orderId, kind });
  await withDatabase(system, (db) => db.query("delete from order_signals where order_id = $1 and kind = $2", [input.orderId, input.kind]));
}
