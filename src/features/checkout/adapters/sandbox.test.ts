import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { externalFetch, resolveAdapter } from "@/lib/adapters/resolver";
import { confirmationLookupPath } from "../lookup";
import { sandboxAdapters } from "./sandbox";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/adapters/resolver", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/adapters/resolver")>(),
  externalFetch: vi.fn(),
}));

const request = {
  recipient: "maintainer@example.invalid",
  template: "order_confirmation",
  idempotencyKey: "order_confirmation:00000000-0000-4000-8000-000000000001",
  lookup: { region: "us" as const, orderId: "00000000-0000-4000-8000-000000000001" },
};
const deliveryId = "00000000-0000-4000-8000-000000000002";
const configuration = {
  TARGET_KIND: "manual-test",
  VERCEL_ENV: "preview",
  ADAPTER_EMAIL: "sandbox",
  RESEND_API_KEY: "synthetic-provider-credential",
  RESEND_FROM_EMAIL: "sender@example.invalid",
  RESEND_ALLOWED_RECIPIENTS: " backup@example.invalid, maintainer@example.invalid ",
  RESEND_API_ORIGIN: "https://provider.example.invalid",
  CHECKOUT_EMAIL_ORIGIN: "https://checkout.example.invalid",
  CHECKOUT_EMAIL_TEMPLATE_APPROVAL: "order-confirmation-v1",
  JOBS_SHARED_SECRET: "synthetic-signing-value",
};

beforeEach(() => {
  for (const [name, value] of Object.entries(configuration)) vi.stubEnv(name, value);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

function emailAdapter() {
  const email = sandboxAdapters.email;
  if (!email) throw new Error("Expected the installed sandbox email adapter.");
  return email;
}

it.each([
  ["TARGET_KIND", "test"],
  ["VERCEL_ENV", "production"],
  ["ADAPTER_EMAIL", "mock"],
  ["RESEND_API_KEY", ""],
  ["RESEND_FROM_EMAIL", ""],
  ["RESEND_ALLOWED_RECIPIENTS", ""],
  ["RESEND_API_ORIGIN", "http://provider.example.invalid"],
  ["CHECKOUT_EMAIL_ORIGIN", "https://checkout.example.invalid/path"],
  ["CHECKOUT_EMAIL_TEMPLATE_APPROVAL", ""],
  ["CHECKOUT_EMAIL_TEMPLATE_APPROVAL", "a-different-version"],
])("falls back to Mock when %s has value %s", async (name, value) => {
  vi.stubEnv(name, value);
  expect(sandboxAdapters.email).toBeNull();
  expect((await resolveAdapter("email")).mode).toBe("mock");
  expect(externalFetch).not.toHaveBeenCalled();
});

it("returns the same Mock delivery ID for an unlisted recipient, unknown template or missing lookup data", async () => {
  vi.stubEnv("ADAPTER_EMAIL", "mock");
  const mock = await resolveAdapter("email");
  const mockId = await mock.implementation.send(request);
  vi.stubEnv("ADAPTER_EMAIL", "sandbox");
  const email = emailAdapter();
  await expect(email.send({ ...request, recipient: "maintainer+other@example.invalid" })).resolves.toBe(mockId);
  await expect(email.send({ ...request, template: "order_shipped" })).resolves.toBe(mockId);
  await expect(email.send({ ...request, lookup: undefined })).resolves.toBe(mockId);
  expect(externalFetch).not.toHaveBeenCalled();
});

it("passes the same idempotency key and uses the configured origins and bilingual lookup template", async () => {
  expect((await resolveAdapter("email")).mode).toBe("sandbox");
  vi.mocked(externalFetch).mockImplementation(async () => Response.json({ id: deliveryId }));
  const email = emailAdapter();
  await expect(email.send(request)).resolves.toBe(deliveryId);
  await expect(email.send(request)).resolves.toBe(deliveryId);
  const fetch = vi.mocked(externalFetch);
  expect(fetch).toHaveBeenCalledTimes(2);
  const first = fetch.mock.calls[0];
  if (!first) throw new Error("Expected a sandbox email request.");
  const [adapter, url, approvedOrigin, init] = first;
  expect(fetch.mock.calls[1]?.[3]).toMatchObject({ headers: init?.headers, body: init?.body });
  expect(adapter).toBe("email");
  expect(url.href).toBe(configuration.RESEND_API_ORIGIN + "/emails");
  expect(approvedOrigin).toBe(configuration.RESEND_API_ORIGIN);
  expect(init).toMatchObject({ method: "POST", cache: "no-store", redirect: "error", headers: {
    Authorization: "Bearer " + configuration.RESEND_API_KEY,
    "Content-Type": "application/json",
    "Idempotency-Key": request.idempotencyKey,
  } });
  const link = configuration.CHECKOUT_EMAIL_ORIGIN + confirmationLookupPath(request.lookup.region, request.lookup.orderId);
  const payload = JSON.parse(String(init?.body));
  expect(payload).toMatchObject({
    from: configuration.RESEND_FROM_EMAIL,
    to: [request.recipient],
    subject: "订单确认 / Order confirmation",
    text: expect.stringContaining(link),
  });
  expect(payload.text).toContain("You can look up your order");
});

it("uses an eight-second abort signal and sanitizes timeout failures", async () => {
  const controller = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(controller.signal);
  vi.mocked(externalFetch).mockImplementationOnce(async (_name, _url, _origin, init) => {
    expect(init?.signal).toBe(controller.signal);
    controller.abort(new DOMException("private provider detail", "TimeoutError"));
    init?.signal?.throwIfAborted();
    return Response.json({ id: deliveryId });
  });
  try {
    await expect(emailAdapter().send(request)).rejects.toThrow(/^Order confirmation email could not be sent\.$/);
    expect(timeout).toHaveBeenCalledWith(8_000);
  } finally {
    timeout.mockRestore();
  }
});

it.each([
  () => Response.json({}),
  () => Response.json({ id: "private provider detail" }),
  () => new Response("private provider detail"),
  () => Response.json({ message: "private provider detail" }, { status: 400 }),
])("returns a generic error for invalid or failed provider responses", async (response) => {
  vi.mocked(externalFetch).mockResolvedValueOnce(response());
  await expect(emailAdapter().send(request)).rejects.toThrow(/^Order confirmation email could not be sent\.$/);
});
