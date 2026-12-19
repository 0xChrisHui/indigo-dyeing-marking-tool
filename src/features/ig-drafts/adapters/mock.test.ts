import { expect, it, vi } from "vitest";
import { generationFault } from "../model";
import { instagramMock, mockEvents } from "./mock";

vi.mock("server-only", () => ({}));

const { query, lockRun } = vi.hoisted(() => ({ query: vi.fn(), lockRun: vi.fn() }));
vi.mock("@/lib/db/server", () => ({
  withDatabase: (_actor: unknown, run: (db: { query: typeof query }) => unknown) => run({ query }),
}));
vi.mock("../scope", () => ({ lockRun, system: { kind: "system" } }));

it("records a publish attempt for its run and refuses to publish", async () => {
  lockRun.mockResolvedValueOnce(true);
  query.mockReset().mockResolvedValue({ rowCount: 1 });
  const createDraft = vi.fn();
  const mock = instagramMock({ createDraft }, "fixture-run-a");

  await expect(mock.publish()).rejects.toThrow("Instagram posts are published manually.");
  expect(query.mock.calls.map(([, values]) => values)).toEqual([[mockEvents.publish, "fixture-run-a"]]);
  expect(createDraft).not.toHaveBeenCalled();
});

it("records a failed generation call at the boundary without invoking the implementation", async () => {
  lockRun.mockResolvedValueOnce(true);
  query.mockReset().mockResolvedValue({ rowCount: 1 });
  const createDraft = vi.fn();
  const mock = instagramMock({ createDraft }, "fixture-run-b");

  await expect(mock.createDraft("fixture-rings")).rejects.toThrow("Synthetic Instagram generation failure.");
  expect(query.mock.calls.map(([, values]) => values)).toEqual([
    [mockEvents.createDraft, "fixture-run-b"],
    [generationFault, "fixture-run-b"],
  ]);
  expect(createDraft).not.toHaveBeenCalled();
});
