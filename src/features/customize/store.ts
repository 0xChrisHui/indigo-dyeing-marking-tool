import "server-only";
import { z } from "zod";
import { regionKey } from "@/lib/contracts";
import { withDatabase } from "@/lib/db/server";
import { acceptedTypes, uploadLimit } from "./upload-config";
import type { CustomizeSession } from "./session";

export const system = { kind: "system" } as const;
export const uploadType = z.enum(acceptedTypes);
export const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const uploadIntent = z.strictObject({
  region: regionKey.exclude(["cn"]),
  digest, bytes: z.int().min(1).max(uploadLimit), contentType: uploadType,
});
export const previewInput = z.discriminatedUnion("source", [
  z.strictObject({ region: regionKey, source: z.literal("sample"), id: z.string().min(1).max(128) }),
  z.strictObject({ region: regionKey.exclude(["cn"]), source: z.literal("upload"), id: z.uuid() }),
]);

export const uploadRow = z.object({
  id: z.uuid(), owner_key: z.string(), request_key: digest, pathname: z.string(),
  content_type: uploadType, byte_size: z.int().min(1).max(uploadLimit),
  status: z.enum(["intent", "ready", "withdrawn"]), expires_at: z.coerce.date(),
});
export type Upload = z.infer<typeof uploadRow>;

export const fixtureConfig = z.strictObject({
  clock: z.iso.datetime(),
  previewLimit: z.int().min(1).max(10).optional(),
  moderation: z.boolean().default(false),
  previewFault: z.boolean().default(false),
  moderationFault: z.boolean().default(false),
});
export type FixtureConfig = z.infer<typeof fixtureConfig>;

export const previewRow = z.object({
  id: z.uuid(), owner_key: z.string(), acceptance_run: z.string().nullable(),
  region_key: regionKey, upload_id: z.uuid().nullable(), sample_id: z.string().nullable(),
  seed: z.int().nullable(), disclaimer_version: z.string().nullable(), requested_at: z.coerce.date().nullable(),
  ready_at: z.coerce.date().nullable(),
  image_path: z.string().nullable(),
});
export type PreviewRow = z.infer<typeof previewRow>;

export const imageHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export function uploadRoute(id: string) { return "/api/customize/uploads/" + id; }
export function previewRoute(id: string) { return "/api/customize/previews/" + id; }
export function jobKey(id: string, run?: string | null) {
  return (run ? run + ":" : "") + "preview:" + id;
}

export async function findUpload(id: string, owner?: string) {
  return withDatabase(system, async (db) => {
    const { rows } = await db.query(`
      select u.id, u.owner_key, u.request_key, u.pathname, u.content_type, u.byte_size, u.status, u.expires_at
      from uploads u join previews p on p.upload_id = u.id
      where u.id = $1 and ($2::text is null or u.owner_key = $2) and u.owner_key = p.owner_key
    `, [id, owner ?? null]);
    return rows[0] ? uploadRow.parse(rows[0]) : null;
  });
}

export async function readConfig(runId: string) {
  return withDatabase(system, async (db) => {
    const { rows } = await db.query("select fixture from previews where acceptance_run = $1 and fixture is not null", [runId]);
    return rows[0] ? fixtureConfig.parse(rows[0].fixture) : null;
  });
}

export async function requestedClock(session: CustomizeSession) {
  const config = session.run ? await readConfig(session.run.runId) : null;
  return { config, now: config ? new Date(config.clock) : new Date() };
}
