import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { identityFromHeaders, parseIdentity, purgeRun, registerRun, requireRun, type RunIdentity } from "@/lib/acceptance/runs";
import { withDatabase } from "@/lib/db/server";
import { available } from "./session";
import { findUpload, fixtureConfig, previewRoute, system, uploadRoute } from "./store";
import { sampleImage } from "./samples";
import { acceptChunk, completeIntent, registerIntent } from "./uploads";

const moduleId = "customize";
const namespace = {
  runId: z.string(), owner: z.string(), origin: z.url(), expiresAt: z.iso.datetime(),
};
export const seedInput = z.strictObject({
  ...namespace, clock: z.iso.datetime(),
  input: z.strictObject({
    previewSource: z.literal("upload").optional(),
    moderation: z.boolean().optional(),
    previewLimit: z.int().min(1).max(10).optional(),
  }),
});
export const cleanupInput = z.strictObject({ ...namespace, expiredOnly: z.boolean() });
export const controlInput = z.strictObject({
  clock: z.iso.datetime().optional(),
  fault: z.discriminatedUnion("adapter", [
    z.strictObject({ adapter: z.literal("preview"), mode: z.enum(["always-fail", "off"]) }),
    z.strictObject({ adapter: z.literal("moderation"), mode: z.enum(["uncertain", "off"]) }),
  ]).optional(),
  runJobs: z.string().max(80).optional(),
});

export function fixtureAccess(request: Request) {
  return available() && Boolean(authorizeFixture(request, moduleId));
}

export function activeRun(request: Request) {
  return requireRun(moduleId, identityFromHeaders(request.headers));
}

export async function seedRun(identity: RunIdentity, data: z.infer<typeof seedInput>) {
  await registerRun(moduleId, identity, new Date(data.expiresAt));
  const config = fixtureConfig.parse({ clock: data.clock, moderation: data.input.moderation, previewLimit: data.input.previewLimit });
  await withDatabase(system, (db) => db.query(`
    insert into previews (owner_key, acceptance_run, fixture) values ($1, $2, $3)
    on conflict (acceptance_run) where fixture is not null do nothing
  `, [identity.owner, identity.runId, JSON.stringify(config)]));
  const ids: Record<string, string> = {};
  if (data.input.previewSource === "upload") {
    const bytes = await sampleImage("eu", "fixture-rings");
    if (!bytes) throw new Error("Synthetic upload source is missing.");
    const intent = await registerIntent({ run: identity, owner: identity.owner }, {
      region: "eu", digest: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length, contentType: "image/jpeg",
    }, false);
    if (!intent) throw new Error("Synthetic upload intent is unavailable.");
    if (intent.state === "intent") {
      const receipt = intent.received.length === 0 ? await acceptChunk(intent.id, identity.owner, 0, bytes) : null;
      const upload = receipt?.complete?.intent ?? await findUpload(intent.id, identity.owner);
      if (!upload || !await completeIntent(upload, { blob: false, bytes: receipt?.complete?.bytes })) throw new Error("Synthetic upload did not validate.");
    }
    ids.upload = intent.id;
  }
  return { ids, resources: { database: "customize-test-db", blob: "customize-mock-media" } };
}

export async function runState(identity: RunIdentity) {
  return withDatabase(system, async (db) => {
    const uploads = await db.query<{ id: string }>(`
      select u.id from previews p join uploads u on u.id = p.upload_id and u.owner_key = p.owner_key
      where p.acceptance_run = $1 and u.status = 'ready' order by u.created_at, u.id
    `, [identity.runId]);
    const previews = await db.query<{ id: string }>(`
      select p.id from previews p left join uploads u on u.id = p.upload_id and u.owner_key = p.owner_key
      where p.acceptance_run = $1 and p.ready_at is not null and (p.upload_id is null or u.status = 'ready')
      order by p.ready_at, p.created_at, p.id
    `, [identity.runId]);
    const jobs = await db.query("select id, status, attempts from tasks where acceptance_run = $1 order by created_at, id", [identity.runId]);
    return {
      uploads: uploads.rows.map(({ id }) => ({ id, mediaRoute: uploadRoute(id) })),
      previews: previews.rows.map(({ id }) => ({ id, imageRoute: previewRoute(id) })),
      jobs: jobs.rows,
    };
  });
}

export async function setControls(identity: RunIdentity, input: z.infer<typeof controlInput>) {
  const delta = {
    clock: input.clock,
    previewFault: input.fault?.adapter === "preview" ? input.fault.mode === "always-fail" : undefined,
    moderationFault: input.fault?.adapter === "moderation" ? input.fault.mode === "uncertain" : undefined,
  };
  await withDatabase(system, (db) => db.query(
    "update previews set fixture = fixture || $2::jsonb where acceptance_run = $1 and fixture is not null",
    [identity.runId, JSON.stringify(delta)],
  ));
}

export async function cleanupRun(input: z.infer<typeof cleanupInput>) {
  const identity = parseIdentity(input);
  if (!identity) return false;
  const approved = await withDatabase(system, async (db) => {
    const { rows } = await db.query<{ expires_at: Date }>(`
      select expires_at from acceptance_runs where run_id = $1 and owner = $2 and module = $3
    `, [identity.runId, identity.owner, moduleId]);
    const expires = rows[0]?.expires_at;
    if (!expires || (input.expiredOnly && expires.getTime() > Date.now())) return "noop";
    if (expires.getTime() !== Date.parse(input.expiresAt)) return "invalid";
    const owners = [identity.owner, identity.owner + ":buyer-b"];
    const prefix = "acceptance/" + identity.runId + "/customize/%";
    await db.query(`
      delete from moderation_reviews where upload_id in (select id from uploads where owner_key = any($1) and pathname like $2)
    `, [owners, prefix]);
    await db.query("delete from previews where acceptance_run = $1 and owner_key = any($2)", [identity.runId, owners]);
    await db.query("delete from uploads where owner_key = $1 and pathname like $2", [owners[1], prefix]);
    return "purge";
  });
  if (approved === "purge") await purgeRun(identity);
  return approved !== "invalid";
}
