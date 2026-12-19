import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { deriveRun } from "@/lib/acceptance/derive";
import { parseIdentity, requireRun, type RunIdentity } from "@/lib/acceptance/runs";
import { previewSnapshot } from "@/lib/contracts";
import { previewRoute } from "@/features/customize/store";
import { hongKong, mainland } from "./input";

export const adminFixtureOrder = z.strictObject({
  parent: z.strictObject({ runId: z.string(), owner: z.string() }).refine((value) => Boolean(parseIdentity(value))),
  buyer: z.literal("buyer-b").optional(),
  slot: z.literal(2).optional(),
  shipping: z.discriminatedUnion("destination", [
    z.strictObject({ destination: z.literal("mainland"), address: mainland }),
    z.strictObject({ destination: z.literal("hong-kong"), address: hongKong }),
  ]).optional(),
  media: z.strictObject({ upload: z.uuid(), preview: z.uuid() }).optional(),
}).refine(({ buyer, media, slot }) => !buyer || (!media && !slot), "Buyer B has one separate order without buyer A's media.");

type Extension = z.infer<typeof adminFixtureOrder>;

export async function authorizeAdminFixtureOrder(request: Request | undefined, run: RunIdentity, extension: Extension) {
  if (!request || !authorizeFixture(request, "admin") || !authorizeFixture(request, "checkout")) return false;
  const parent = parseIdentity(extension.parent);
  if (!parent) return false;
  const checkout = deriveRun(parent, "checkout");
  if (run.runId !== checkout.runId || run.owner !== checkout.owner) return false;
  if (!await requireRun("admin", parent) || !await requireRun("checkout", checkout)) return false;
  if (!extension.media) return true;
  return Boolean(authorizeFixture(request, "customize") && await requireRun("customize", deriveRun(parent, "customize")));
}

export async function adminFixturePreview(db: PoolClient, parent: RunIdentity, media: NonNullable<Extension["media"]>) {
  const customize = deriveRun(parent, "customize");
  const { rows } = await db.query<{ seed: number; disclaimer_version: string; ready_at: Date }>(`
    select p.seed, p.disclaimer_version, p.ready_at
    from previews p join uploads u on u.id = p.upload_id and u.owner_key = p.owner_key
    where p.id = $1 and u.id = $2 and p.acceptance_run = $3 and p.owner_key = $4
      and p.ready_at is not null and u.status = 'ready'
  `, [media.preview, media.upload, customize.runId, customize.owner]);
  const row = rows[0];
  return row ? previewSnapshot.parse({
    previewId: media.preview, imageRoute: previewRoute(media.preview), source: "upload",
    seed: row.seed, disclaimerVersion: row.disclaimer_version, createdAt: row.ready_at.toISOString(),
  }) : null;
}
