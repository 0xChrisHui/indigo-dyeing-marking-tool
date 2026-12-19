import { createHmac, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { testAssets } from "@/lib/crypto/addresses";
import { validAddress } from "./address";
import { orderPrice } from "./model";
import { verifyStripe } from "./stripe-signature";

describe("sandbox payment validation", () => {
  it("verifies the raw body and rejects tampering or stale/future signatures", () => {
    const now = new Date("2026-01-05T00:00:00Z");
    const secret = randomUUID();
    const payload = Buffer.from(JSON.stringify({ id: randomUUID() }));
    const sign = (offsetSeconds: number) => {
      const timestamp = now.getTime() / 1_000 + offsetSeconds;
      return "t=" + timestamp + ",v1=" + createHmac("sha256", secret).update(timestamp + ".").update(payload).digest("hex");
    };

    expect(verifyStripe(payload, sign(0), secret, now)).toEqual(JSON.parse(payload.toString()));
    expect(() => verifyStripe(Buffer.concat([payload, Buffer.from(" ")]), sign(0), secret, now)).toThrow();
    expect(() => verifyStripe(payload, sign(-301), secret, now)).toThrow();
    expect(() => verifyStripe(payload, sign(301), secret, now)).toThrow();
  });

  it("uses the checkout totals in their settlement currency", () => {
    const totals = { baseUSD: 2500, baseCNY: 16750, amount: 1 };
    const shipping = { country: "CN", region: "cn" as const, items: [],
      domesticLeg: 0, internationalLeg: 0, total: 0, currency: "CNY", quotedAt: "", expiresAt: "" };
    expect(orderPrice({ totals, shipping })).toEqual({ amount: 16750, currency: "CNY" });
    expect(orderPrice({ totals, shipping: { ...shipping, region: "global" } })).toEqual({ amount: 2500, currency: "USD" });
  });

  it("checks refund address checksums and rejects Bitcoin mainnet addresses", () => {
    const address = testAssets["bitcoin-testnet3"].address;
    expect(validAddress("bitcoin-testnet3", address)).toBe(true);
    expect(validAddress("bitcoin-testnet3", address.slice(0, -1) + "q")).toBe(false);
    expect(validAddress("bitcoin-testnet3", "bc" + address.slice(2))).toBe(false);
    expect(validAddress("sepolia", "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed")).toBe(true);
    expect(validAddress("sepolia", "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAEd")).toBe(false);
  });
});
