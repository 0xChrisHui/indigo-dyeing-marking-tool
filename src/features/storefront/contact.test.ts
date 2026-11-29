import { afterEach, describe, expect, it, vi } from "vitest";
import { contactInput } from "./contact-input";
import { recordContact } from "./contact";
import { POST } from "@/app/[region]/contact/message/route";

const { rateLimit, withDatabase, query } = vi.hoisted(() => ({
  rateLimit: vi.fn(),
  withDatabase: vi.fn(),
  query: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/limits", () => ({ rateLimit }));
vi.mock("@/lib/db/server", () => ({ withDatabase }));

const synthetic = { email: "buyer@example.invalid", message: "示例留言" };
const route = { params: Promise.resolve({ region: "cn" }) };

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

describe("storefront contact", () => {
  it("validates and trims both fields before persistence", async () => {
    expect(contactInput.parse({ email: " " + synthetic.email, message: synthetic.message + "\n" })).toEqual(synthetic);

    for (const data of [
      { ...synthetic, email: "invalid" },
      { ...synthetic, message: "  " },
      { ...synthetic, message: "a".repeat(2001) },
      { ...synthetic, message: "a\0b" },
      { ...synthetic, admin: true },
    ]) {
      const response = await POST(new Request("http://localhost/cn/contact/message", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      }), route);
      expect(response.status).toBe(400);
    }
    expect(rateLimit).not.toHaveBeenCalled();
  });

  it("caps streamed input even when no content length is sent", async () => {
    const response = await POST(new Request("http://localhost/cn/contact/message", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "a".repeat(16_385),
    }), route);
    expect(response.status).toBe(413);
    expect(rateLimit).not.toHaveBeenCalled();
  });

  it("uses the trusted client identity and writes no record after throttling", async () => {
    vi.stubEnv("VERCEL_ENV", "");
    rateLimit.mockResolvedValue(false);
    const response = await POST(new Request("http://localhost/cn/contact/message", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "192.0.2.12" },
      body: JSON.stringify(synthetic),
    }), route);

    expect(response.status).toBe(429);
    expect(rateLimit).toHaveBeenCalledWith("storefront-contact", "unknown", 2);
    expect(withDatabase).not.toHaveBeenCalled();
  });

  it("uses one business transaction for the submission and a PII-free audit entry", async () => {
    rateLimit.mockResolvedValue(true);
    withDatabase.mockImplementation((_actor, operation) => operation({ query }));
    const id = await recordContact(synthetic, new Headers());

    expect(id).toMatch(/^[a-f0-9-]{36}$/);
    expect(withDatabase).toHaveBeenCalledTimes(1);
    expect(withDatabase).toHaveBeenCalledWith({ kind: "system" }, expect.any(Function));
    expect(query).toHaveBeenNthCalledWith(1, expect.stringContaining("insert into contact_messages"), [id, synthetic.email, synthetic.message]);
    expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining("insert into audit_log"), ["contact_message_received", id]);
  });
});
