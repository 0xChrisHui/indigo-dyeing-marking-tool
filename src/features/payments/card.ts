import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { PoolClient } from "pg";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { recordOrderSignal } from "@/features/checkout";
import { identityFromHeaders, requireRun } from "@/lib/acceptance/runs";
import { resolveAdapter } from "@/lib/adapters/resolver";
import type { Order } from "@/lib/contracts";
import { privateJson, readBytes } from "@/features/customize/http";
import { attemptRow, orderPrice, uuid, type AttemptRow } from "./model";
import { archiveExpiredStripe, expiredStripe, fixture, lockOrder, minute, moduleId, notice, settle, system, withDatabase, type OrderRecord } from "./store";

import { verifyStripe } from "./stripe-signature";
import { stripeReturnOrigin } from "./return-origin";

export const reconcileType = "payments.reconcile";
const reconcileDelays = [30, 30, 60, 240, 1090];
const unavailable = () => privateJson({ code: "payment_unavailable" }, 503);
const conflict = () => privateJson({ code: "order_not_payable" }, 409);
const openStatuses = ["creating", "pending"] as const;
const manualRefund = "stripe_manual_refund_required";
const day = 24 * 60 * minute;

function paymentView(attempt: z.infer<typeof attemptRow>) {
  return privateJson({ attemptId: attempt.provider_id, amount: attempt.amount, currency: attempt.currency,
    checkoutUrl: attempt.checkout_url }, 201);
}

const sandboxResult = z.object({
  orderId: z.string(), reservationId: z.uuid(), amount: z.int(), currency: z.string(), checkoutUrl: z.string().nullable(),
});
async function attemptFor(db: PoolClient, id: string) {
  const { rows } = await db.query("select * from payments where order_id = $1", [id]);
  return rows[0] ? attemptRow.parse(rows[0]) : null;
}

async function archivedAttemptFor(db: PoolClient, orderId: string, providerId: string) {
  const { rows } = await db.query(`
    select *, 'stripe' as method from stripe_attempt_history where order_id = $1 and provider_id = $2
  `, [orderId, providerId]);
  return rows[0] ? attemptRow.parse(rows[0]) : null;
}

async function confirmStripe(db: PoolClient, row: OrderRecord, attempt: AttemptRow, providerId: string, now: Date, archived = false) {
  if (attempt.status === "succeeded") return null;
  const table = archived ? "stripe_attempt_history" : "payments";
  if (attempt.status === "needs_review") {
    if (attempt.paid_unconfirmed_since) return attempt.paid_unconfirmed_since;
    await db.query(`update ${table} set paid_unconfirmed_since = $2 where reservation_id = $1`, [attempt.reservation_id, now]);
    return now;
  }
  // Another payment may finish the order while Stripe's webhook or the lookup is in flight.
  if (archived || row.paid_at) {
    await db.query(`
      update ${table} set status = 'needs_review', exception_code = $2, paid_unconfirmed_since = $3 where reservation_id = $1
    `, [attempt.reservation_id, manualRefund, now]);
    await notice(db, row.id, manualRefund, now);
    return now;
  }
  if (await settle(db, attempt, "stripe:" + providerId, now)) return null;
  await db.query("update payments set paid_unconfirmed_since = $2 where reservation_id = $1", [attempt.reservation_id, now]);
  return now;
}

async function scheduleReconciliation(db: PoolClient, attempt: z.infer<typeof attemptRow>, run: string | null, round: number, now: Date) {
  const delay = reconcileDelays[round];
  if (delay === undefined) return;
  await db.query(`
    insert into tasks (task_type, idempotency_key, run_after, acceptance_run)
    values ($1,$2,$3,$4) on conflict (idempotency_key) do nothing
  `, [reconcileType, [reconcileType, run, attempt.reservation_id, round.toString(), attempt.order_id].filter(Boolean).join(":"),
    new Date(now.getTime() + delay * minute), run]);
}

export async function startCard(order: Order, request: Request) {
  const price = orderPrice(order);
  if (price.amount <= 0) return conflict();
  const { mode, implementation } = await resolveAdapter("payments-intl");
  if (mode === "mock" && process.env.TARGET_KIND !== "test") return unavailable();
  const returnOrigin = mode === "sandbox" ? stripeReturnOrigin(request) : null;
  if (mode === "sandbox" && !returnOrigin) return unavailable();
  await refreshStaleStripe(order.orderId);

  const reserved = await withDatabase(system, async (db) => {
    const row = await lockOrder(db, order.orderId);
    if (row?.status !== "pending_payment") return null;
    const config = await fixture(db, row.acceptance_run);
    const now = config ? new Date(config.clock) : new Date();
    const previous = await attemptFor(db, row.id);
    if (previous && !expiredStripe(previous)) {
      return previous.method === "stripe" && openStatuses.some((status) => previous.status === status) &&
        (previous.provider_id || now.getTime() < previous.created_at.getTime() + 23 * 60 * minute) ? previous : null;
    }

    const quote = await db.query("select 1 from crypto_quotes where order_id = $1 and expires_at >= $2 limit 1", [row.id, now]);
    if (quote.rowCount) return null;
    if (previous) await archiveExpiredStripe(db, previous, now);
    const reservationId = randomUUID();
    const { rows } = await db.query(`
      insert into payments (order_id, method, amount, currency, status, created_at, reservation_id, stripe_idempotency_key, stripe_return_origin)
      values ($1,'stripe',$2,$3,'creating',$4,$5,$6,$7)
      on conflict (order_id) do update set method = excluded.method, amount = excluded.amount, currency = excluded.currency,
        status = excluded.status, created_at = excluded.created_at, reservation_id = excluded.reservation_id,
        stripe_idempotency_key = excluded.stripe_idempotency_key, stripe_return_origin = excluded.stripe_return_origin,
        provider_id = null, checkout_url = null, exception_code = null
      returning *
    `, [row.id, price.amount, price.currency, now, reservationId, "stripe:" + reservationId, returnOrigin]);
    return attemptRow.parse(rows[0]);
  });
  if (!reserved) return conflict();
  if (reserved.provider_id) return paymentView(reserved);

  let result;
  let checkoutUrl: string | null = null;
  try {
    const input = { orderId: reserved.order_id, amount: reserved.amount, currency: reserved.currency,
      region: order.shipping.region, reservationId: reserved.reservation_id,
      returnOrigin: reserved.stripe_return_origin,
      idempotencyKey: reserved.stripe_idempotency_key ?? "stripe:" + reserved.order_id };
    result = await implementation.createIntent(input);
    if (mode === "sandbox") {
      const session = sandboxResult.parse(result);
      if (session.orderId !== reserved.order_id || session.reservationId !== reserved.reservation_id || session.amount !== reserved.amount ||
          session.currency !== reserved.currency || !session.checkoutUrl) return unavailable();
      checkoutUrl = session.checkoutUrl;
    }
  } catch {
    return unavailable();
  }

  return withDatabase(system, async (db) => {
    const row = await lockOrder(db, reserved.order_id);
    const previous = await attemptFor(db, reserved.order_id);
    if (!row || previous?.reservation_id !== reserved.reservation_id ||
        (previous.provider_id && previous.provider_id !== result.id)) return unavailable();
    if (previous.status === "creating") {
      await db.query("update payments set provider_id = $2, checkout_url = $3, status = 'pending' where order_id = $1",
        [row.id, result.id, checkoutUrl]);
      const config = await fixture(db, row.acceptance_run);
      await scheduleReconciliation(db, previous, row.acceptance_run, 0, config ? new Date(config.clock) : new Date());
    }
    const attempt = await attemptFor(db, row.id);
    return row.status === "pending_payment" && attempt?.status === "pending" ? paymentView(attempt) : conflict();
  });
}

const event = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  type: z.enum(["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.expired"]),
  livemode: z.literal(false),
  data: z.object({ object: z.object({
    id: z.string().max(128), client_reference_id: z.uuid(), amount_total: z.int().positive(),
    currency: z.enum(["usd", "cny"]), payment_status: z.enum(["paid", "unpaid"]),
    livemode: z.literal(false), mode: z.literal("payment"), object: z.literal("checkout.session"),
    metadata: z.object({ reservationId: z.uuid() }),
  }) }),
});
const syntheticEvent = event.extend({
  livemode: z.literal(false).optional(),
  data: z.object({ object: event.shape.data.shape.object.partial({ livemode: true, mode: true, object: true, metadata: true }) }),
});

export async function stripeWebhook(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature || signature.length > 2048 || process.env.VERCEL_ENV === "production") return privateJson({ code: "invalid_signature" }, 400);
  const synthetic = Boolean(authorizeFixture(request, moduleId));
  const run = synthetic ? await requireRun(moduleId, identityFromHeaders(request.headers)) : undefined;
  const config = run ? await withDatabase(system, (db) => fixture(db, run.runId)) : null;
  const { mode } = await resolveAdapter("payments-intl");
  const secret = config?.signingValue ?? (mode === "sandbox" ? process.env.STRIPE_WEBHOOK_SECRET : undefined);
  if (!secret) return privateJson({ code: "invalid_signature" }, 400);
  const now = config ? new Date(config.clock) : new Date();
  let signed: unknown;
  try {
    const bytes = await readBytes(request, 256 * 1024);
    if (!bytes) throw new Error("Missing payload.");
    signed = verifyStripe(bytes, signature, secret, now);
  } catch {
    if (process.env.DATABASE_URL) await withDatabase(system, (db) => db.query(
      "insert into audit_log (event_kind, subject_id, created_at) values ('stripe_signature_rejected',$1,$2)", [run?.runId ?? null, now]));
    return privateJson({ code: "invalid_signature" }, 400);
  }
  const parsed = (config ? syntheticEvent : event).safeParse(signed);
  if (!parsed.success) return privateJson({ received: true });
  const { id, type, data: { object } } = parsed.data;
  const result = await withDatabase(system, async (db) => {
    const row = await lockOrder(db, object.client_reference_id);
    if (!row || row.acceptance_run !== (run?.runId ?? null)) return privateJson({ received: true });
    const current = await attemptFor(db, row.id);
    const archived = current?.provider_id !== object.id ? await archivedAttemptFor(db, row.id, object.id) : null;
    const attempt = archived ?? current;
    if (attempt?.method !== "stripe" || attempt.amount !== object.amount_total ||
        attempt.currency !== object.currency.toUpperCase()) return privateJson({ received: true });
    if (!config && (!object.id.startsWith("cs_test_") || object.metadata?.reservationId !== attempt.reservation_id)) {
      return privateJson({ received: true });
    }
    if (attempt.provider_id && attempt.provider_id !== object.id) return privateJson({ received: true });
    if (!attempt.provider_id) {
      if (config) return unavailable();
      // The signed reservation lets the callback recover a session created before a lost intent response.
      await db.query("update payments set provider_id = $2, status = 'pending' where order_id = $1", [row.id, object.id]);
      await scheduleReconciliation(db, attempt, row.acceptance_run, 0, now);
    }

    const control = await fixture(db, row.acceptance_run, true);
    if (control?.abortPayment) {
      await db.query("update payment_events set fixture = fixture - 'abortPayment' where provider_event_id = $1", ["fixture:" + row.acceptance_run]);
      await db.query("savepoint payment_attempt");
    }
    const recorded = await db.query<{ id: string }>(`
      insert into payment_events (order_id, acceptance_run, provider_event_id, kind, received_at)
      values ($1,$2,$3,$4,$5) on conflict (provider_event_id) do nothing returning id
    `, [row.id, row.acceptance_run, id, type, now]);
    let since = attempt.paid_unconfirmed_since ?? null;
    const paid = type !== "checkout.session.expired" && object.payment_status === "paid";
    if (recorded.rows[0]) {
      await db.query("insert into audit_log (event_kind, subject_id, created_at) values ('stripe_event_verified',$1,$2)",
        [recorded.rows[0].id, now]);
      if (paid) {
        since = await confirmStripe(db, row, attempt, object.id, now, Boolean(archived));
      } else if (!archived && type === "checkout.session.expired" && object.payment_status === "unpaid" &&
          (attempt.status === "creating" || attempt.status === "pending")) {
        await db.query("update payments set status = 'expired', exception_code = null where order_id = $1", [row.id]);
      }
    } else if (paid && attempt.status === "needs_review" && !since) {
      since = await confirmStripe(db, row, attempt, object.id, now, Boolean(archived));
    }
    if (control?.abortPayment) {
      await db.query("rollback to savepoint payment_attempt");
      return unavailable();
    }
    return since ? { orderId: row.id, since } : privateJson({ received: true });
  });
  // The checkout signal uses its own transaction. Publish after releasing the order lock, and retry on replay.
  if (result instanceof Response) return result;
  await recordOrderSignal(result.orderId, "paid_unconfirmed", result.since);
  return privateJson({ received: true });
}

export async function reconcileCard(key: string) {
  const parts = key.split(":");
  const orderId = uuid.parse(parts.at(-1));
  const reservationId = uuid.safeParse(parts.at(-3)).data;
  const round = reservationId ? z.coerce.number().int().min(0).max(reconcileDelays.length - 1).parse(parts.at(-2)) : 0;
  await reconcileStripe(orderId, { reservationId, round });
}

export async function refreshStaleStripe(orderId: string) {
  await reconcileStripe(orderId, null);
}

async function reconcileStripe(orderId: string, task: { reservationId?: string; round: number } | null) {
  const reservationId = task?.reservationId;
  const pending = await withDatabase(system, async (db) => {
    const attempt = await attemptFor(db, orderId);
    const replaced = reservationId ? reservationId !== attempt?.reservation_id :
      attempt?.method !== "stripe" || Boolean(attempt.stripe_idempotency_key);
    if (task && replaced) {
      const { rows } = await db.query(`
        select min(paid_unconfirmed_since) as paid_unconfirmed_since
        from stripe_attempt_history where order_id = $1 and ($2::uuid is null or reservation_id = $2)
      `, [orderId, reservationId ?? null]);
      return { archivedSince: z.date().nullish().parse(rows[0]?.paid_unconfirmed_since) };
    }
    if (attempt?.method !== "stripe" || !attempt.provider_id) return null;
    const result = await db.query<{ acceptance_run: string | null }>("select acceptance_run from orders where id = $1", [orderId]);
    return { attempt, config: await fixture(db, result.rows[0]?.acceptance_run ?? null) };
  });
  if (!pending) return;
  if ("archivedSince" in pending) {
    if (pending.archivedSince) await recordOrderSignal(orderId, "paid_unconfirmed", pending.archivedSince);
    return;
  }
  const providerId = pending.attempt.provider_id;
  if (!providerId) return;
  if (pending.attempt.paid_unconfirmed_since) {
    await recordOrderSignal(orderId, "paid_unconfirmed", pending.attempt.paid_unconfirmed_since);
    return;
  }
  if (pending.attempt.status !== "pending") return;
  const now = pending.config ? new Date(pending.config.clock) : new Date();
  if (!task && now.getTime() - pending.attempt.created_at.getTime() < day) return;
  const { mode, implementation } = await resolveAdapter("payments-intl");
  let status: "paid" | "expired" | "pending" | "unreachable" = "unreachable";
  try {
    if (pending.config) {
      status = pending.config.stripeFault === "paid-without-webhook" ? "paid" :
        pending.config.stripeFault ?? "pending";
    } else if (mode === "sandbox") {
      const session = await implementation.lookupIntent(providerId);
      const validated = sandboxResult.parse(session);
      if (session && session.id === providerId && validated.orderId === orderId && validated.reservationId === pending.attempt.reservation_id &&
          validated.amount === pending.attempt.amount && validated.currency === pending.attempt.currency) status = session.status;
    } else {
      status = "pending";
    }
  } catch {
    status = "unreachable";
  }

  const since = await withDatabase(system, async (db) => {
    const row = await lockOrder(db, orderId);
    const attempt = await attemptFor(db, orderId);
    if (!row) return null;
    if (attempt?.reservation_id !== pending.attempt.reservation_id) {
      const archived = status === "paid" ? await archivedAttemptFor(db, orderId, providerId) : null;
      return archived ? confirmStripe(db, row, archived, providerId, now, true) : null;
    }
    if (status === "paid") return confirmStripe(db, row, attempt, providerId, now);
    if (attempt.status !== "pending") return attempt.paid_unconfirmed_since ?? null;
    if (status === "expired") {
      await db.query("update payments set status = 'expired', exception_code = null where order_id = $1", [orderId]);
    } else if (status === "unreachable") {
      await db.query("update payments set exception_code = 'paid_unconfirmed' where order_id = $1", [orderId]);
      await notice(db, orderId, "stripe_lookup_unavailable", now);
    } else if (attempt.exception_code === "paid_unconfirmed") {
      await db.query("update payments set exception_code = null where reservation_id = $1", [attempt.reservation_id]);
    }
    if (task && (status === "pending" || status === "unreachable")) {
      await scheduleReconciliation(db, attempt, row.acceptance_run, task.round + 1, now);
    }
    return null;
  });
  if (since) await recordOrderSignal(orderId, "paid_unconfirmed", since);
}
