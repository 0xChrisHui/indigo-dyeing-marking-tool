import { expect, it, vi } from "vitest";
import { advanceDraft } from "./queue";

vi.mock("server-only", () => ({}));
const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/lib/db/server", () => ({
  withDatabase: (_actor: unknown, run: (db: { query: typeof query }) => unknown) => run({ query }),
}));
vi.mock("./scope", () => ({ lockRun: async () => true }));

it.each(["approve", "export"] as const)("blocks %s when a source is withdrawn after the initial read", async (action) => {
  const id = "00000000-0000-4000-8000-000000000001";
  query.mockReset()
    .mockResolvedValueOnce({ rowCount: 1 })
    .mockResolvedValueOnce({ rows: [{
      id, status: action === "approve" ? "pending" : "approved", caption: "Indigo fixture",
      sampleId: "fixture-rings", region: "global", week: "2026-01-05",
      captionLanguage: "en", imageAvailable: true, ready: true,
    }] })
    .mockResolvedValueOnce({ rowCount: 0 });

  await expect(advanceDraft({ actor: { kind: "admin", id: "fixture-admin" } }, id, action))
    .resolves.toBe("content_unavailable");
  expect(query).toHaveBeenCalledTimes(3);
  expect(query.mock.calls[2]?.[0]).toMatch(/for share of c[\s\S]+for share of s/);
});
