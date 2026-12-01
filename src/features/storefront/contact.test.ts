import { beforeEach, expect, it, vi } from "vitest";
import { saveContact } from "./contact-data";
import { messageLimit, messageMaxLength, readContactInput } from "./contact-input";
import { matchesRequestOrigin } from "./request-origin";

vi.mock("server-only", () => ({}));
const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/lib/db/server", () => ({
  withDatabase: async (_actor: unknown, work: (db: { query: typeof query }) => Promise<unknown>) => work({ query }),
}));

beforeEach(() => query.mockReset().mockResolvedValue({ rowCount: 1 }));

function parse(input: unknown) {
  return readContactInput(new Request("http://localhost/cn/contact/message", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  }));
}

it("validates and trims contact input", async () => {
  await expect(parse({ email: " buyer@example.invalid ", message: "  Example message  " }))
    .resolves.toMatchObject({ success: true, data: { email: "buyer@example.invalid", message: "Example message" } });
  for (const value of [
    { email: "invalid", message: "Example" },
    { email: "buyer@example.invalid", message: " " },
    { email: "buyer@example.invalid", message: "Example\0" },
    { email: "buyer@example.invalid", message: "a".repeat(messageMaxLength + 1) },
    { email: "buyer@example.invalid", message: "a".repeat(17_000) },
    { email: "buyer@example.invalid", message: "Example", sender: "other" },
  ]) {
    await expect(parse(value)).resolves.toMatchObject({ success: false });
  }
});

it("serializes by hashed sender and applies the same limit across email addresses", async () => {
  const input = { email: "buyer@example.invalid", message: "Example" };
  await expect(saveContact(input, "unknown", "fixture-secret")).resolves.toBe(true);
  const [lock, insert, audit] = query.mock.calls;
  expect(lock?.[0]).toContain("pg_advisory_xact_lock");
  const hash = lock?.[1][0];
  expect(hash).toMatch(/^[a-f0-9]{64}$/);
  expect(insert?.[0]).toContain("interval '1 minute'");
  expect(insert?.[1]).toEqual([expect.any(String), input.email, input.message, hash, null, messageLimit]);
  expect(audit?.[1]).toEqual(["storefront.contact.received", insert?.[1][0]]);
  query.mockClear().mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValueOnce({ rowCount: 0 });
  await expect(saveContact({ ...input, email: "other@example.invalid" }, "unknown", "fixture-secret")).resolves.toBe(false);
  expect(query).toHaveBeenCalledTimes(2);
  expect(query.mock.calls[0]?.[1]).toEqual([hash]);
});

it("checks the originating host when Next normalizes the request URL", () => {
  const request = new Request("http://localhost:3100/cn/contact/message", {
    headers: { Host: "127.0.0.1:3100", "X-Forwarded-Host": "example.invalid" },
  });
  expect(matchesRequestOrigin(request, "http://127.0.0.1:3100")).toBe(true);
  expect(matchesRequestOrigin(request, "https://127.0.0.1:3100")).toBe(false);
  expect(matchesRequestOrigin(request, "http://example.invalid")).toBe(false);
});
