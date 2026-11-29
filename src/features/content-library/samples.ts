import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { regionKey, sampleDesign } from "@/lib/contracts";
import { blobStore } from "@/lib/blob";
import { withDatabase } from "@/lib/db/server";
import { imageRoute, nextSampleStatus, normalize, sampleChanges, sampleId, sampleInput, weekStart } from "./model";
import { lockRun, samplePrefix, scopeClock, uploadOwner, type LibraryScope } from "./scope";

export const visibleSamples = "((not starts_with(sample_id, 'e2e-')) or starts_with(sample_id, $1))";
const scopeSamples = "(case when $1::text is null then not starts_with(sample_id, 'e2e-') else starts_with(sample_id, $1) end)";
const columns = "sample_id, title, image_route, status, source, region_key, approved_by, approved_at, created_at";
const row = z.object({
  sample_id: sampleId, title: z.string(), image_route: z.string(), status: sampleDesign.shape.status,
  source: z.string(), region_key: regionKey, approved_by: z.string().nullable(),
  approved_at: z.date().nullable(), created_at: z.date(),
});
export type SampleRow = z.infer<typeof row>;

export function fixtureSample(region: z.infer<typeof regionKey>) {
  return sampleDesign.parse({
    sampleId: "fixture-rings", regionKeys: [...regionKey.options],
    title: region === "cn" ? "示例 · 蓝染圆纹" : "Example · Indigo rings",
    imageRoute: imageRoute("fixture-rings"), status: "approved", source: "fixture",
    approvedBy: "fixture-admin", approvedAt: "2026-01-05T00:00:00.000Z",
  });
}

export function publicSample(sample: SampleRow) {
  return sampleDesign.parse({
    sampleId: sample.sample_id, regionKeys: [sample.region_key], title: sample.title,
    imageRoute: imageRoute(sample.sample_id), status: sample.status, source: sample.source,
    approvedBy: sample.approved_by ? "admin" : null, approvedAt: sample.approved_at?.toISOString() ?? null,
  });
}

export function topicKey(topic: string, runId?: string) {
  return createHash("sha256").update(JSON.stringify([normalize(topic), runId ?? null])).digest("hex");
}

export function sampleStoragePath(uploadId: string) {
  return "/library-upload/" + uploadId;
}

export function listSamples(scope: LibraryScope) {
  return withDatabase({ kind: "admin", id: scope.admin.id }, async (db) => {
    const result = await db.query(`select ${columns} from sample_designs where ${scopeSamples} order by created_at desc, sample_id`,
      [samplePrefix(scope.run)]);
    return row.array().parse(result.rows);
  });
}

export function approvedSamples(region: z.infer<typeof regionKey>, prefix: string | null) {
  return withDatabase({ kind: "guest" }, async (db) => {
    const result = await db.query(`
      select ${columns} from sample_designs where ${visibleSamples} and status = 'approved'
        and (region_key = $2 or sample_id = 'fixture-rings')
      order by created_at, sample_id
    `, [prefix, region]);
    return row.array().parse(result.rows).map((sample) => sample.sample_id === "fixture-rings" ? fixtureSample(region) : publicSample(sample));
  });
}

export function sampleMedia(id: string, prefix: string | null, scope?: LibraryScope) {
  return withDatabase(scope ? { kind: "admin", id: scope.admin.id } : { kind: "guest" }, async (db) => {
    const where = scope ? scopeSamples : visibleSamples + " and status = 'approved'";
    const result = await db.query(`select ${columns} from sample_designs where ${where} and sample_id = $2`, [prefix, id]);
    return row.optional().parse(result.rows[0]);
  });
}

export function saveDraft(scope: LibraryScope, input: z.infer<typeof sampleInput>) {
  const source = blobStore("samples-private") ? "upload" : "upload_mock";
  const now = scopeClock(scope.run);
  return withDatabase({ kind: "admin", id: scope.admin.id }, async (db) => {
    if (!await lockRun(db, scope.run)) return { code: "not_found" } as const;
    const upload = await db.query(`select 1 from uploads where id = $1 and owner_key = $2 and status = 'ready'`,
      [input.uploadId, uploadOwner(scope)]);
    if (upload.rowCount !== 1) return { code: "invalid_upload" } as const;

    const id = (samplePrefix(scope.run) ?? "") + randomUUID();
    const values = [id, input.title, sampleStoragePath(input.uploadId), input.region,
      topicKey(input.topic, scope.run?.runId), weekStart(now), now, source];
    const inserted = await db.query(`
      insert into sample_designs (sample_id, title, image_route, status, source, region_key, topic, week_start, created_at)
      values ($1, $2, $3, 'draft', $8, $4, $5, $6, $7)
      on conflict (topic, region_key, week_start) do nothing
    `, values);
    return inserted.rowCount === 1 ? { id } as const : { code: "duplicate_topic" } as const;
  });
}

export function changeSample(scope: LibraryScope, id: string, change: z.infer<typeof sampleChanges>) {
  return withDatabase({ kind: "admin", id: scope.admin.id }, async (db) => {
    if (!await lockRun(db, scope.run)) return "not_found";
    const selected = await db.query(`
      select ${columns} from sample_designs where ${scopeSamples} and sample_id = $2 for update
    `, [samplePrefix(scope.run), id]);
    const sample = row.optional().parse(selected.rows[0]);
    if (!sample || sample.sample_id === "fixture-rings") return "not_found";
    const status = nextSampleStatus(sample.status, change);
    if (!status) return "invalid_transition";
    await db.query(`
      update sample_designs set status = $2,
        approved_by = case when $2 = 'approved' then $3 else approved_by end,
        approved_at = case when $2 = 'approved' then $4 else approved_at end
      where sample_id = $1
    `, [id, status, scope.admin.id, scopeClock(scope.run)]);
    await db.query("insert into audit_log (event_kind, actor_id, subject_id) values ($1, $2, $3)",
      ["sample_" + status, scope.admin.id, id]);
    return status;
  });
}
