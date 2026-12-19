import { describe, expect, it } from "vitest";
import manifest from "../../../env.manifest.json";
import { stripeReturnOrigin, stripeReturnUrl } from "./return-origin";

const buyer = "https://buyer.example.invalid";
const otherBuyer = "https://other.example.invalid";
const branch = "https://fixture-branch.vercel.app";
const deployment = "https://fixture-deployment.vercel.app";
const orderId = "11111111-1111-4111-8111-111111111111";
const env = {
  VERCEL_ENV: "preview",
  TARGET_KIND: "manual-test",
  VERCEL_URL: new URL(deployment).host,
  VERCEL_BRANCH_URL: new URL(branch).host,
  STRIPE_CHECKOUT_ORIGINS: buyer + ", " + otherBuyer,
  EDGE_PROXY_SECRET: "fixture-relay-value",
};

function request(host = buyer, origin: string | null = buyer, extra: Record<string, string> = {}) {
  const headers = new Headers({ host: new URL(host).host, "sec-fetch-site": "same-origin", ...extra });
  if (origin !== null) headers.set("origin", origin);
  return new Request(host + "/api/payments/stripe/intents", { method: "POST", headers });
}

describe("Stripe Checkout return origins", () => {
  it("selects the configured browser origin on either assigned site or the deployment", () => {
    expect(stripeReturnOrigin(request(), env)).toBe(buyer);
    expect(stripeReturnOrigin(request(otherBuyer, otherBuyer), env)).toBe(otherBuyer);
    expect(stripeReturnOrigin(request(deployment, deployment), env)).toBe(deployment);
    expect(stripeReturnOrigin(request(branch, branch), env)).toBe(branch);
    expect(stripeReturnOrigin(request(otherBuyer, null), env)).toBe(otherBuyer);
  });

  it("accepts a configured browser origin through the authenticated relay only", () => {
    const relay = { [manifest.edgeHeaders.secret]: env.EDGE_PROXY_SECRET };
    expect(stripeReturnOrigin(request(branch, buyer, relay), env)).toBe(buyer);
    expect(stripeReturnOrigin(request(branch, buyer), env)).toBeNull();
    expect(stripeReturnOrigin(request(branch, "https://elsewhere.example.invalid", relay), env)).toBeNull();
    expect(stripeReturnOrigin(request(branch, null, relay), env)).toBeNull();
    expect(stripeReturnOrigin(request(branch, buyer, { ...relay, "sec-fetch-site": "cross-site" }), env)).toBeNull();
  });

  it("rejects unconfigured or malformed origins, unmatched hosts and forged forwarded hosts", () => {
    expect(stripeReturnOrigin(request(buyer, otherBuyer), env)).toBeNull();
    expect(stripeReturnOrigin(request(buyer, otherBuyer, { "x-forwarded-host": new URL(otherBuyer).host }), env)).toBeNull();
    for (const invalid of ["http://buyer.example.invalid", buyer + "/path", buyer + "?query=1", "null", "https://user@buyer.example.invalid"]) {
      expect(stripeReturnOrigin(request(buyer, invalid), env)).toBeNull();
    }
    expect(stripeReturnOrigin(request(), { ...env, STRIPE_CHECKOUT_ORIGINS: "http://buyer.example.invalid" })).toBeNull();
    expect(stripeReturnOrigin(request(), { ...env, TARGET_KIND: "test" })).toBeNull();
    expect(stripeReturnOrigin(request(), { ...env, VERCEL_ENV: "production" })).toBeNull();
  });

  it("keeps a reserved origin and uses the return landing for new reservations", () => {
    expect(stripeReturnUrl("us", orderId, buyer, env).href).toBe(buyer + "/us/pay/return?orderId=" + orderId);
    expect(stripeReturnUrl("us", orderId, buyer, { ...env, STRIPE_CHECKOUT_ORIGINS: otherBuyer }).href)
      .toBe(buyer + "/us/pay/return?orderId=" + orderId);
    expect(() => stripeReturnUrl("us", orderId, "http://buyer.example.invalid", env)).toThrow();
  });

  it("keeps the legacy URL parameters for a reservation made before the migration", () => {
    expect(stripeReturnUrl("us", orderId, null, env).href).toBe(deployment + "/us/pay?orderId=" + orderId);
  });
});
