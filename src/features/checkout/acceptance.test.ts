import { beforeEach, describe, expect, test, vi } from "vitest";
import { deriveRun } from "@/lib/acceptance/derive";
import { seedInput, seedRun } from "./acceptance";

const mocks = vi.hoisted(() => ({
  authorizeFixture: vi.fn(),
  registerRun: vi.fn(),
  query: vi.fn(),
  insertOrder: vi.fn(),
  shippingQuote: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/acceptance/authorize", () => ({ authorizeFixture: mocks.authorizeFixture }));
vi.mock("@/lib/db/server", () => ({
  withDatabase: (_actor: unknown, operation: (db: { query: typeof mocks.query }) => unknown) => operation({ query: mocks.query }),
}));
vi.mock("@/lib/acceptance/runs", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/acceptance/runs")>(),
  registerRun: mocks.registerRun,
}));
vi.mock("@/lib/jobs/runner", () => ({ runJobs: vi.fn() }));
vi.mock("./session", async (importOriginal) => ({
  ...await importOriginal<typeof import("./session")>(),
  available: () => true,
}));
vi.mock("./orders", () => ({
  insertOrder: mocks.insertOrder,
  fixturePreview: (id: string) => ({ previewId: id, source: "sample" }),
}));
vi.mock("./shipping", () => ({ shippingQuote: mocks.shippingQuote }));

const parent = {
  runId: "e2e-10000000-0000-4000-8000-000000000001",
  owner: "fixture-10000000-0000-4000-8000-000000000002",
};
const checkout = deriveRun(parent, "checkout");
const customize = deriveRun(parent, "customize");
const request = new Request("https://preview.example.invalid");
const clock = "2026-11-30T00:00:00.000Z";
const upload = "10000000-0000-4000-8000-000000000003";
const preview = "10000000-0000-4000-8000-000000000004";
const address = {
  recipient: "Synthetic recipient", phone: "13800000000", province: "Zhejiang",
  city: "Hangzhou", district: "Xihu", detail: "Synthetic delivery point",
};
const extension = {
  parent, shipping: { destination: "mainland", address }, media: { upload, preview },
};

function input(adminOrder: unknown = extension, run = checkout) {
  return {
    ...run, clock, origin: request.url, expiresAt: new Date(Date.now() + 60_000).toISOString(),
    input: { orderState: "paid", adminOrder },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.authorizeFixture.mockReturnValue({ modules: "*" });
  mocks.shippingQuote.mockResolvedValue({ region: "cn" });
  mocks.insertOrder.mockResolvedValue({ id: "order" });
  mocks.query.mockImplementation(async (sql: string, params: unknown[]) => {
    if (sql.includes("from acceptance_runs")) {
      const run = [parent, checkout, customize].find((entry) => entry.runId === params[0]);
      const moduleId = run === parent ? "admin" : run === checkout ? "checkout" : "customize";
      return { rows: run ? [{ owner: run.owner, module: moduleId, expires_at: new Date(Date.now() + 60_000) }] : [] };
    }
    if (sql.includes("from previews")) {
      return { rows: [{ seed: 42, disclaimer_version: "illustration-v1", ready_at: new Date(clock) }] };
    }
    return { rows: [] };
  });
});

describe("admin checkout seeds", () => {
  test("validates the usual destination address and rejects URL overrides", () => {
    expect(seedInput.safeParse(input()).success).toBe(true);
    expect(seedInput.safeParse(input({
      ...extension, shipping: { destination: "mainland", address: { ...address, phone: "00000000000" } },
    })).success).toBe(false);
    expect(seedInput.safeParse(input({ ...extension, media: { upload, preview, url: request.url } })).success).toBe(false);
  });

  test("binds the checkout order to the registered customize upload and preview", async () => {
    expect(await seedRun(checkout, seedInput.parse(input()), request)).toMatchObject({ ids: { order: "order", preview } });
    expect(mocks.shippingQuote).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      country: "CN", cnDestination: "mainland",
    }), expect.any(Date), undefined);
    expect(mocks.query).toHaveBeenCalledWith(expect.stringContaining("u.status = 'ready'"), [preview, upload, customize.runId, customize.owner]);
    expect(mocks.insertOrder).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      owner: checkout.owner, address, preview: expect.objectContaining({
        previewId: preview, imageRoute: "/api/customize/previews/" + preview, source: "upload",
      }),
    }));
  });

  test("refuses unsigned requests and checkout runs derived from a different parent", async () => {
    mocks.authorizeFixture.mockReturnValueOnce(undefined);
    expect(await seedRun(checkout, seedInput.parse(input()), request)).toBeNull();
    const wrong = deriveRun(parent, "other");
    expect(await seedRun(wrong, seedInput.parse(input(extension, wrong)), request)).toBeNull();
    expect(mocks.registerRun).not.toHaveBeenCalled();
    expect(mocks.insertOrder).not.toHaveBeenCalled();
  });

  test("refuses media without a matching ready preview in the derived run", async () => {
    const original = mocks.query.getMockImplementation()!;
    mocks.query.mockImplementation((sql, params) => sql.includes("from previews") ? { rows: [] } : original(sql, params));
    expect(await seedRun(checkout, seedInput.parse(input()), request)).toBeNull();
    expect(mocks.insertOrder).not.toHaveBeenCalled();
  });

  test("requires an active parent and derived checkout run", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [] });
    expect(await seedRun(checkout, seedInput.parse(input()), request)).toBeNull();
    expect(mocks.registerRun).not.toHaveBeenCalled();
    expect(mocks.insertOrder).not.toHaveBeenCalled();
  });

  test("isolates buyer B without sharing buyer A's upload", async () => {
    expect(seedInput.safeParse(input({ ...extension, buyer: "buyer-b" })).success).toBe(false);
    const second = { parent, buyer: "buyer-b" };
    await seedRun(checkout, seedInput.parse(input(second)), request);
    expect(mocks.insertOrder).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      run: checkout.runId, owner: checkout.owner + ":buyer-b",
    }));
  });

  test("supports two independently seeded orders for the same buyer", async () => {
    const saved = { cart: upload, preview, clock };
    const original = mocks.query.getMockImplementation()!;
    mocks.query.mockImplementation((sql, params) => sql.includes("select detail from order_events")
      ? { rows: [{ detail: saved }] } : original(sql, params));
    await seedRun(checkout, seedInput.parse(input()), request);
    await seedRun(checkout, seedInput.parse(input({ ...extension, slot: 2 })), request);
    await seedRun(checkout, seedInput.parse(input({ ...extension, slot: 2 })), request);
    const carts = mocks.insertOrder.mock.calls.map(([, draft]) => draft.cartId);
    expect(carts).toHaveLength(3);
    expect(carts[0]).toBe(upload);
    expect(carts[1]).not.toBe(carts[0]);
    expect(carts[2]).toBe(carts[1]);
  });

  test("checks media ownership and pairing even when retrying a saved order", async () => {
    const original = mocks.query.getMockImplementation()!;
    mocks.query.mockImplementation((sql, params) => {
      if (sql.includes("select id, preview_id from orders")) return { rows: [{ id: "order", preview_id: preview }] };
      if (sql.includes("from previews")) return { rows: [] };
      return original(sql, params);
    });
    expect(await seedRun(checkout, seedInput.parse(input()), request)).toBeNull();
    expect(mocks.insertOrder).not.toHaveBeenCalled();
  });

  test("preserves the default US quote and static sample", async () => {
    const data = { ...input(), input: { orderState: "paid", usRateCentsPerKg: 1800 } };
    await seedRun(checkout, seedInput.parse(data));
    expect(mocks.registerRun).toHaveBeenCalledWith("checkout", checkout, expect.any(Date));
    expect(mocks.shippingQuote).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      region: "us", country: "US",
    }), expect.any(Date), 1800);
    expect(mocks.insertOrder).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      owner: checkout.owner, preview: expect.objectContaining({ source: "sample" }),
    }));
  });
});
