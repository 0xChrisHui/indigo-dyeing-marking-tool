import { beforeEach, expect, it, vi } from "vitest";
import { RiceReturnNotice } from "./index";

const { currentSession, readBuyerOrder, hasOpenIntent } = vi.hoisted(() => ({
  currentSession: vi.fn(), readBuyerOrder: vi.fn(), hasOpenIntent: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/features/checkout/session", () => ({ available: () => true, currentSession }));
vi.mock("@/features/checkout/orders", () => ({ readBuyerOrder }));
vi.mock("./store", () => ({ hasOpenIntent }));

const orderId = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.resetAllMocks();
  currentSession.mockResolvedValue({ owner: "buyer" });
  readBuyerOrder.mockResolvedValue({ region: "cn" });
  hasOpenIntent.mockResolvedValue(true);
});

it("renders the localized return hint for an accessible CN order with an open Rice intent", async () => {
  await expect(RiceReturnNotice({ region: "cn", orderId })).resolves.toMatchObject({
    type: "p", props: { children: expect.stringContaining("返回应用") },
  });
  expect(hasOpenIntent).toHaveBeenCalledWith(orderId);
});

it("omits the notice for other regions and inaccessible or non-Rice orders", async () => {
  await expect(RiceReturnNotice({ region: "me", orderId })).resolves.toBeNull();
  readBuyerOrder.mockResolvedValueOnce(null);
  await expect(RiceReturnNotice({ region: "cn", orderId })).resolves.toBeNull();
  expect(hasOpenIntent).not.toHaveBeenCalled();
  hasOpenIntent.mockResolvedValueOnce(false);
  await expect(RiceReturnNotice({ region: "cn", orderId })).resolves.toBeNull();
});

it.each(["zh", "zh-Hant", "en", "es", "ar"])("has the return hint in %s", async (locale) => {
  const { default: messages } = await import("./messages/" + locale + ".json");
  expect(messages.returnHint).toEqual(expect.any(String));
  expect(messages.returnHint.trim()).not.toBe("");
});
