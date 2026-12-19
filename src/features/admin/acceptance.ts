import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { deriveRun } from "@/lib/acceptance/derive";
import { identityFromHeaders, parseIdentity, registerRun, requireRun, type RunIdentity } from "@/lib/acceptance/runs";
import { mockSessionCookie } from "@/lib/adapters/admin-auth/mock";
import { withDatabase } from "@/lib/db/server";
import { recordOrderSignal } from "@/features/checkout";
import { cleanupRun as cleanupCheckout, seedRun as seedCheckout } from "@/features/checkout/acceptance";
import { setFixtureSession as checkoutSession } from "@/features/checkout/session";
import { cleanupRun as cleanupCustomize, seedRun as seedCustomize } from "@/features/customize/acceptance";
import { requestPreview, runPreviewJobs } from "@/features/customize/previews";
import { cookieOptions as customizeCookies, fixtureActors, fixtureSession, sessionCookie as customizeCookie } from "@/features/customize/session";
import { findFixture, system } from "./model";
import { browserCookie, cookieOptions as adminCookies, issueSession } from "./sessions";
import { scanAlerts } from "./alerts";
import { orderList } from "./orders";
import { settingsFor } from "./settings";

const moduleId = "admin";
const namespace = { runId: z.string(), owner: z.string(), origin: z.url(), expiresAt: z.iso.datetime() };
const orderChoices = z.enum(["paid", "in_production", "pending_payment", "paid_unconfirmed"]);
export const seedInput = z.strictObject({
  ...namespace, clock: z.iso.datetime(),
  input: z.strictObject({
    orders: orderChoices.array().max(2).default([]), testOrderIndex: z.int().min(1).max(2).optional(),
    lead: z.boolean().optional(), withdrawal: z.boolean().optional(), matrix: z.boolean().optional(),
    semiSubject: z.enum(["registered", "unregistered"]).optional(),
  }),
});
export const cleanupInput = z.strictObject({ ...namespace, expiredOnly: z.boolean() });
export const controlsInput = z.strictObject({
  clock: z.iso.datetime().optional(), runJobs: z.literal("alerts.scan").optional(),
  fault: z.strictObject({ adapter: z.literal("semi"), mode: z.enum(["expired-code", "wrong-verifier", "redirect-mismatch"]) }).optional(),
});
export const actors = fixtureActors;

const sampleAddress = {
  recipient: "Synthetic recipient", phone: "15353000580", province: "Zhejiang",
  city: "Hangzhou", district: "Xihu", detail: "Synthetic delivery point",
};
const actorId = (run: RunIdentity, kind: string) => deriveRun(run, kind).runId.slice(4);

export function fixtureAccess(request: Request) {
  return Boolean(authorizeFixture(request, moduleId));
}

function derivedAccess(request: Request) {
  return Boolean(authorizeFixture(request, "checkout") && authorizeFixture(request, "customize"));
}

export function activeRun(request: Request) {
  return requireRun(moduleId, identityFromHeaders(request.headers));
}

export async function seedRun(request: Request, run: RunIdentity, data: z.infer<typeof seedInput>) {
  const input = data.input;
  if (!fixtureAccess(request) || !derivedAccess(request)) return null;
  const expiry = new Date(data.expiresAt);
  await registerRun(moduleId, run, expiry);
  const settings = input.matrix ? { "shipping:US": 1000 } : {};
  await withDatabase(system, (db) => db.query(`
    insert into admin_fixture_runs (run_id, owner_key, origin, actor_id, clock, semi_subject, settings)
    values ($1,$2,$3,$4,$5,$6,$7) on conflict (run_id) do nothing
  `, [run.runId, run.owner, data.origin, actorId(run, "admin-actor"), data.clock, input.semiSubject ?? null, settings]));

  const ids: Record<string, string> = { admin: actorId(run, "admin-actor") };
  if (input.lead || input.matrix) {
    ids.lead = actorId(run, "admin-lead");
    await withDatabase(system, (db) => db.query(`
      insert into leads (id, run_id, name, detail, created_at)
      values ($1,$2,'Synthetic group','Group inquiry',$3) on conflict (id) do nothing
    `, [ids.lead, run.runId, data.clock]));
  }

  const checkout = deriveRun(run, "checkout");
  const customize = deriveRun(run, "customize");
  if (input.orders.length) {
    await registerRun("checkout", checkout, expiry);
    await registerRun("customize", customize, expiry);
    const seeded = await seedCustomize(customize, { ...data, ...customize, input: { previewSource: "upload" } });
    const upload = seeded.ids.upload;
    if (!upload) throw new Error("Synthetic upload unavailable.");
    const session = { run: customize, owner: customize.owner };
    const preview = await requestPreview(session, { region: "eu", source: "upload", id: upload });
    if (preview.kind !== "queued") throw new Error("Synthetic preview unavailable.");
    await runPreviewJobs(session, preview.now);
    ids.upload = upload;
    ids.preview = preview.id;
  }

  const orderIds: string[] = [];
  for (const [index, state] of input.orders.entries()) {
    const buyerB = input.matrix && index === 1;
    const seeded = await seedCheckout(checkout, {
      ...data, ...checkout,
      input: {
        orderState: state === "paid_unconfirmed" ? "pending_payment" : state,
        isTest: input.testOrderIndex === index + 1,
        adminOrder: {
          parent: run, buyer: buyerB ? "buyer-b" : undefined, slot: !buyerB && index === 1 ? 2 : undefined,
          shipping: { destination: "mainland", address: sampleAddress },
          media: !buyerB && ids.upload && ids.preview ? { upload: ids.upload, preview: ids.preview } : undefined,
        },
      },
    }, request);
    if (!seeded?.ids.order) throw new Error("Synthetic order unavailable.");
    const orderId = seeded.ids.order;
    orderIds.push(orderId);
    ids[index === 0 ? "order" : "order2"] = orderId;
    if (state === "paid_unconfirmed") await recordOrderSignal(orderId, "paid_unconfirmed", new Date(data.clock));
  }

  await withDatabase(system, (db) => db.query(`
    update admin_fixture_runs set order_ids = $2, upload_id = $3, preview_id = $4 where run_id = $1
  `, [run.runId, orderIds, ids.upload ?? null, ids.preview ?? null]));
  return { ids, resources: { database: "admin-test-db", blob: "customize-mock-media" } };
}

export async function signIn(request: Request, run: RunIdentity, actor: z.infer<typeof actors>) {
  const fixture = await findFixture(run.runId);
  if (!fixture) return false;
  const jar = await cookies();
  const identity = actor === "admin" ? { id: fixture.actor_id, role: "admin" as const } :
    actor === "maker-a" || actor === "maker-b" ? { id: actorId(run, actor), role: "maker" as const } : null;
  jar.delete(mockSessionCookie);
  jar.set(browserCookie, "", adminCookies(0));
  await issueSession(identity, { run: run.runId });
  const checkout = deriveRun(run, "checkout");
  const customize = deriveRun(run, "customize");
  if (authorizeFixture(request, "checkout") && await requireRun("checkout", checkout)) await checkoutSession(checkout, actor);
  if (authorizeFixture(request, "customize") && await requireRun("customize", customize)) {
    jar.set(customizeCookie, fixtureSession(customize, actor), customizeCookies(3600));
  }
  return true;
}

export async function setControls(run: RunIdentity, input: z.infer<typeof controlsInput>) {
  const result = await withDatabase(system, (db) => db.query<{ clock: Date }>(`
    update admin_fixture_runs
    set clock = coalesce($2, clock), semi_fault = coalesce($3, semi_fault)
    where run_id = $1 and owner_key = $4 returning clock
  `, [run.runId, input.clock ?? null, input.fault?.mode ?? null, run.owner]));
  if (input.runJobs && result.rows[0]) await scanAlerts(result.rows[0].clock, run.runId);
}

export async function snapshot(run: RunIdentity) {
  const fixture = await findFixture(run.runId);
  if (!fixture) return null;
  const [orders, settings, state] = await Promise.all([
    orderList({ id: fixture.actor_id, role: "admin", fixture }),
    settingsFor({ id: fixture.actor_id, role: "admin", fixture }),
    withDatabase(system, async (db) => {
      const audit = await db.query(`
        select actor_id as actor, kind, at, reason, null as "from", null as "to", recorded_at
        from admin_activity where run_id = $1
        union all
        select actor_id, 'order_transition', at, reason, from_state, to_state, at
        from order_events where order_id = any($2::uuid[]) and kind = 'order_transitioned'
        order by at, recorded_at
      `, [run.runId, fixture.order_ids]);
      const outbox = await db.query(`
        select n.kind, n.order_id as "orderId",
          case when n.kind = 'order_shipped' then o.tracking_number else null end as "trackingNumber"
        from notifications_outbox n join orders o on o.id::text = n.order_id
        where o.id = any($1::uuid[]) and n.kind in ('paid_unconfirmed','order_shipped') order by n.created_at, n.id
      `, [fixture.order_ids]);
      const leads = await db.query('select id, deleted_at as "deletedAt" from leads where run_id = $1', [run.runId]);
      const withdrawals = await db.query(`
        select 'pending_deletion_confirmation' as status, upload_id as "uploadId", false as "physicallyDeleted"
        from takedown_requests where run_id = $1
      `, [run.runId]);
      const sessions = await db.query(`
        select actor_id as actor from sessions where run_id = $1 and provider = 'fixture-semi'
          and revoked_at is null and expires_at > now()
      `, [run.runId]);
      return { audit: audit.rows, outbox: outbox.rows, leads: leads.rows, withdrawals: withdrawals.rows, sessions: sessions.rows };
    }),
  ]);
  return { orders: orders.map((order) => fixture.upload_id && order.previewId === fixture.preview_id ? {
    ...order, mediaRoute: "/api/customize/uploads/" + fixture.upload_id,
  } : order), settings, ...state };
}

export async function cleanupRun(request: Request, input: z.infer<typeof cleanupInput>) {
  const run = parseIdentity(input);
  if (!run || !fixtureAccess(request) || !derivedAccess(request)) return false;
  const expiry = await withDatabase(system, async (db) => {
    const { rows } = await db.query<{ expires_at: Date }>(`
      select expires_at from acceptance_runs where run_id = $1 and owner = $2 and module = 'admin'
    `, [run.runId, run.owner]);
    return rows[0]?.expires_at;
  });
  if (!expiry || (input.expiredOnly && expiry.getTime() > Date.now())) return true;
  if (expiry.getTime() !== Date.parse(input.expiresAt)) return false;
  const checkout = deriveRun(run, "checkout");
  const customize = deriveRun(run, "customize");
  const safe = await withDatabase(system, async (db) => {
    const items = await db.query<{ run_id: string; owner: string }>(
      "select run_id, owner from acceptance_runs where owner = any($1::text[])", [[checkout.owner, customize.owner]]);
    const owned = new Map([[checkout.owner, checkout.runId], [customize.owner, customize.runId]]);
    return items.rows.every(({ run_id, owner }) => owned.get(owner) === run_id);
  });
  if (!safe) return false;
  const cleanCheckout = await cleanupCheckout({ ...input, ...checkout });
  const cleanCustomize = await cleanupCustomize({ ...input, ...customize });
  if (!cleanCheckout || !cleanCustomize) return false;
  // Admin never creates uploads under the parent owner. Cascades remove only its own records.
  await withDatabase(system, (db) => db.query(
    "delete from acceptance_runs where run_id = $1 and owner = $2 and module = 'admin'", [run.runId, run.owner]));
  return true;
}
