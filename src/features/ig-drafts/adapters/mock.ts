import "server-only";
import type { Adapters } from "@/lib/adapters/types";
import { withDatabase } from "@/lib/db/server";
import { generationFault } from "../model";
import { lockRun, system } from "../scope";

export const mockEvents = {
  createDraft: "instagram_fixture_mock_create_draft",
  publish: "instagram_fixture_mock_publish",
} as const;

export function instagramMock(implementation: Adapters["instagram"], runId?: string) {
  async function observe(operation: keyof typeof mockEvents) {
    if (!runId) return false;
    return withDatabase(system, async (db) => {
      if (!await lockRun(db, runId)) throw new Error("Instagram fixture run expired.");
      await db.query("insert into audit_log (event_kind, subject_id) values ($1, $2)", [mockEvents[operation], runId]);
      if (operation === "publish") return false;
      const fault = await db.query("select 1 from audit_log where event_kind = $1 and subject_id = $2", [generationFault, runId]);
      return Boolean(fault.rowCount);
    });
  }

  return {
    async createDraft(sampleId: string) {
      if (await observe("createDraft")) throw new Error("Synthetic Instagram generation failure.");
      return implementation.createDraft(sampleId);
    },
    async publish() {
      await observe("publish");
      throw new Error("Instagram posts are published manually.");
    },
  };
}
