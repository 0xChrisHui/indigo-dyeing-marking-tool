import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { get, put } from "@vercel/blob";
import { z } from "zod";
import { moderationResult, previewSnapshot } from "@/lib/contracts";
import { resolveAdapter, trackExternalCall } from "@/lib/adapters/resolver";
import { blobStore } from "@/lib/blob";
import { withDatabase } from "@/lib/db/server";
import { runJobs } from "@/lib/jobs/runner";
import { renderIndigo } from "./filter";
import { approvedSamples, sampleImage } from "./samples";
import type { CustomizeSession } from "./session";
import { fixtureConfig, imageHeaders, jobKey, previewRoute, previewRow, requestedClock, system, type PreviewRow, type previewInput } from "./store";

export const previewType = "customize.preview";
const version = "illustration-v1";
type Owner = CustomizeSession & { owner: string };
type Source = z.infer<typeof previewInput>;
type State = {
  uploadId: string | null;
  preview?: { id: string; state: "pending" | "ready" | "failed" | "uncertain" | "rejected"; attempts: number; imageRoute?: string };
};
const jobState = z.object({
  id: z.uuid(), upload_id: z.uuid().nullable(), ready_at: z.coerce.date().nullable(),
  attempts: z.int().nullable(), status: z.enum(["pending", "running", "succeeded", "failed"]).nullable(),
  verdict: z.enum(["pass", "reject", "uncertain"]).nullable(),
});

function seeded(value: string) {
  return createHash("sha256").update(value).digest().readInt32BE();
}

export async function requestPreview(session: Owner, input: Source) {
  const run = session.run?.runId;
  const { now, config } = await requestedClock(session);
  if (input.source === "sample" && !(await approvedSamples(input.region)).some((sample) => sample.sampleId === input.id)) {
    return { kind: "missing" } as const;
  }
  return withDatabase(system, async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["customize-preview:" + session.owner]);
    let id: string = randomUUID();
    let seed = seeded(input.id);
    if (input.source === "upload") {
      const { rows } = await db.query<{ id: string; request_key: string; requested_at: Date | null }>(`
        select p.id, u.request_key, p.requested_at from previews p join uploads u on u.id = p.upload_id
        where p.owner_key = $1 and u.owner_key = $1 and u.id = $2 and u.status = 'ready'
        for update of u
      `, [session.owner, input.id]);
      const upload = rows[0];
      if (!upload) return { kind: "missing" } as const;
      id = upload.id;
      if (upload.requested_at) return { kind: "queued", id, now } as const;
      seed = seeded(upload.request_key);
    }
    const start = new Date(now);
    start.setUTCHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + 86_400_000);
    const { rows } = await db.query<{ used: number; configured: unknown }>(`
      select count(*)::integer as used, (select value from settings where setting_key = 'daily_preview_limit') as configured
      from previews where owner_key = $1 and requested_at >= $2 and requested_at < $3
    `, [session.owner, start, end]);
    const limit = config?.previewLimit ?? z.int().min(1).max(1000).safeParse(rows[0]?.configured).data ?? 10;
    if ((rows[0]?.used ?? 0) >= limit) return { kind: "limit" } as const;
    if (input.source === "sample") {
      await db.query(`
        insert into previews (id, owner_key, acceptance_run, region_key, sample_id, seed, disclaimer_version, requested_at)
        values ($1,$2,$3,$4,$5,$6,$7,$8)
      `, [id, session.owner, run ?? null, input.region, input.id, seed, version, now]);
    } else {
      await db.query("update previews set seed = $2, disclaimer_version = $3, requested_at = $4, region_key = $5 where id = $1",
        [id, seed, version, now, input.region]);
    }
    await db.query(`
      insert into tasks (task_type, idempotency_key, run_after, acceptance_run) values ($1,$2,$3,$4)
      on conflict (idempotency_key) do nothing
    `, [previewType, jobKey(id, run), now, run ?? null]);
    return { kind: "queued", id, now } as const;
  });
}

export async function runPreviewJobs(session: CustomizeSession, now?: Date) {
  return runJobs(now ?? (await requestedClock(session)).now, { types: [previewType], acceptanceRun: session.run?.runId });
}

export async function retryPreview(session: Owner, id: string) {
  const { now } = await requestedClock(session);
  const updated = await withDatabase(system, async (db) => {
    const { rowCount } = await db.query(`
      update tasks t set run_after = $3
      from previews p left join uploads u on u.id = p.upload_id
      where p.id = $1 and p.owner_key = $2 and p.requested_at is not null and p.ready_at is null
        and (p.upload_id is null or (u.status = 'ready' and u.owner_key = p.owner_key))
        and t.idempotency_key = $4 and t.status = 'pending' and t.attempts between 1 and 2
    `, [id, session.owner, now, jobKey(id, session.run?.runId)]);
    return rowCount === 1;
  });
  if (updated) await runPreviewJobs(session, now);
  return updated;
}

export async function readState(owner: string, region: string, id?: string): Promise<State> {
  return withDatabase(system, async (db) => {
    const { rows: available } = await db.query<{ upload_id: string }>(`
      select p.upload_id from previews p join uploads u on u.id = p.upload_id
      where p.owner_key = $1 and u.owner_key = $1 and u.status = 'ready' and $2 <> 'cn'
      order by p.created_at desc, p.id desc limit 1
    `, [owner, region]);
    const { rows } = await db.query(`
      select p.id, p.upload_id, p.ready_at, t.attempts, t.status, m.verdict
      from previews p
      left join uploads u on u.id = p.upload_id
      left join tasks t on t.idempotency_key = coalesce(p.acceptance_run || ':', '') || 'preview:' || p.id::text
      left join moderation_reviews m on m.upload_id = p.upload_id
      where p.owner_key = $1 and p.region_key = $2 and p.requested_at is not null
        and ($3::uuid is null or p.id = $3)
        and (p.upload_id is null or (u.status = 'ready' and u.owner_key = p.owner_key))
      order by p.requested_at desc, p.created_at desc, p.id desc limit 1
    `, [owner, region, id ?? null]);
    const result: State = { uploadId: available[0]?.upload_id ?? null };
    const record = rows[0] ? jobState.parse(rows[0]) : null;
    if (!record) return result;
    const attempts = record.attempts ?? 0;
    let state: NonNullable<State["preview"]>["state"] = "pending";
    if (record.ready_at) state = "ready";
    else if (record.verdict === "uncertain") state = "uncertain";
    else if (record.verdict === "reject") state = "rejected";
    else if (record.status === "failed" || (record.status === "pending" && attempts > 0)) state = "failed";
    result.preview = { id: record.id, state, attempts, imageRoute: state === "ready" ? previewRoute(record.id) : undefined };
    return result;
  });
}

async function moderate(row: PreviewRow, uploadId: string, uncertain: boolean) {
  const stored = await withDatabase(system, async (db) => {
    const { rows } = await db.query<{ verdict: string }>("select verdict from moderation_reviews where upload_id = $1", [uploadId]);
    return rows[0]?.verdict;
  });
  if (stored) return stored === "pass";
  const { implementation, mode } = await resolveAdapter("moderation");
  const needsManualCheck = uncertain || (process.env.TARGET_KIND === "manual-test" && mode === "mock");
  const assessment = moderationResult.parse(needsManualCheck
    ? { uploadId, verdict: "uncertain", reasons: ["manual_check"] }
    : await implementation.review(uploadId));
  if (assessment.uploadId !== uploadId) throw new Error("Moderation returned a different upload.");
  return withDatabase(system, async (db) => {
    const { rows } = await db.query<{ verdict: string }>(`
      insert into moderation_reviews (upload_id, verdict, reasons)
      select id, $3, $4 from uploads where id = $1 and owner_key = $2 and status = 'ready'
      on conflict (upload_id) do nothing returning verdict
    `, [uploadId, row.owner_key, assessment.verdict, assessment.verdict === "pass" ? [] : ["manual_check"]]);
    if (rows[0]) return rows[0].verdict === "pass";
    const result = await db.query<{ verdict: string }>("select verdict from moderation_reviews where upload_id = $1", [uploadId]);
    return result.rows[0]?.verdict === "pass";
  });
}

export async function generatePreview(key: string) {
  const id = z.uuid().parse(key.split("preview:").at(-1));
  const source = await withDatabase(system, async (db) => {
    const { rows } = await db.query(`
      select p.id, p.owner_key, p.acceptance_run, p.region_key, p.upload_id, p.sample_id,
        p.seed, p.disclaimer_version, p.requested_at, p.ready_at, p.image_path,
        p.work_image, u.status as upload_status, controls.fixture as controls
      from previews p
      left join uploads u on u.id = p.upload_id and u.owner_key = p.owner_key
      left join previews controls on controls.acceptance_run = p.acceptance_run and controls.fixture is not null
      where p.id = $1 and p.requested_at is not null
    `, [id]);
    return rows[0] ? {
      preview: previewRow.parse(rows[0]),
      image: z.instanceof(Buffer).nullable().parse(rows[0].work_image),
      config: fixtureConfig.nullable().parse(rows[0].controls),
      readable: !rows[0].upload_id || rows[0].upload_status === "ready",
    } : null;
  });
  if (!source || !source.readable || source.preview.ready_at) return;
  const row = source.preview;
  if (jobKey(id, row.acceptance_run) !== key || row.seed === null) throw new Error("Preview job does not match its source.");
  const { config } = source;
  if (config?.previewFault) throw new Error("Synthetic preview failure.");
  const moderationEnabled = config?.moderation ??
    (process.env.TARGET_KIND === "manual-test" && process.env.ADAPTER_MODERATION === "sandbox");
  if (row.upload_id && moderationEnabled && !await moderate(row, row.upload_id, config?.moderationFault ?? false)) return;
  const input = row.sample_id ? await sampleImage(row.region_key, row.sample_id) : source.image;
  if (!input) throw new Error("Preview source is unavailable.");
  const image = await renderIndigo(input, row.seed);
  const store = blobStore("previews");
  // A late worker with different output cannot overwrite the image selected by the winning transaction.
  const pathname = store ? "customize/" + id + "-" + createHash("sha256").update(image).digest("hex") + ".jpg" : null;
  if (store && pathname) {
    await trackExternalCall(() => put(pathname, image, {
      ...store, contentType: "image/jpeg", addRandomSuffix: false, allowOverwrite: true, abortSignal: AbortSignal.timeout(8000),
    }));
  }
  await withDatabase(system, async (db) => {
    if (row.upload_id) {
      const upload = await db.query("select id from uploads where id = $1 and owner_key = $2 and status = 'ready' for update",
        [row.upload_id, row.owner_key]);
      if (!upload.rowCount) return;
    }
    await db.query("update previews set ready_at = $2, image_bytes = $3, image_path = $4 where id = $1 and ready_at is null",
      [id, config ? new Date(config.clock) : new Date(), pathname ? null : image, pathname]);
  });
}

async function readablePreview(owner: string, id: string, media = false) {
  return withDatabase({ kind: "guest", id: owner }, async (db) => {
    const { rows } = await db.query(`
      select p.id, p.owner_key, p.acceptance_run, p.region_key, p.upload_id, p.sample_id,
        p.seed, p.disclaimer_version, p.requested_at, p.ready_at, p.image_path,
        case when $3::boolean then p.image_bytes end as image_bytes
      from previews p left join uploads u on u.id = p.upload_id and u.owner_key = p.owner_key
      where p.id = $1 and p.owner_key = $2 and p.ready_at is not null
        and (p.upload_id is null or u.status = 'ready')
    `, [id, owner, media]);
    const record = rows[0];
    return record ? { ...previewRow.parse(record), bytes: z.instanceof(Buffer).nullable().parse(record.image_bytes) } : null;
  });
}

export async function snapshotForOwner(owner: string, id: string) {
  const row = await readablePreview(owner, id);
  if (!row || !row.ready_at) return null;
  return previewSnapshot.parse({
    previewId: row.id, imageRoute: previewRoute(row.id), source: row.upload_id ? "upload" : "sample",
    seed: row.seed, disclaimerVersion: row.disclaimer_version, createdAt: row.ready_at.toISOString(),
  });
}

export async function previewMedia(owner: string, id: string) {
  const row = await readablePreview(owner, id, true);
  if (!row) return null;
  const headers = { ...imageHeaders, "Content-Type": "image/jpeg" };
  if (row.bytes) return new Response(new Uint8Array(row.bytes), { headers });
  const store = blobStore("previews");
  if (!row.image_path || !store) return null;
  const object = await trackExternalCall(() => get(row.image_path ?? "", { ...store, useCache: false, abortSignal: AbortSignal.timeout(12_000) }));
  if (object?.statusCode !== 200) return null;
  if (!await readablePreview(owner, id)) {
    await object.stream.cancel();
    return null;
  }
  return new Response(object.stream, { headers });
}
