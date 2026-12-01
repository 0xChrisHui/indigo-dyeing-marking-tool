import { describe, expect, it } from "vitest";
import { calculatedPoints, checkoutUrl, confirmedTransaction, matchesIntent, type IntentRow, type ProviderIntent } from "./model";

describe("Rice provider records", () => {
  const expected = {
    provider_id: "example-intent", external_order_id: "example-order",
    asset_id: "example-asset", payee_id: "example-payee", amount: "10", mode: "mock" as const,
  } satisfies Pick<IntentRow, "provider_id" | "external_order_id" | "asset_id" | "payee_id" | "amount" | "mode">;
  const record = {
    id: expected.provider_id, external_order_id: expected.external_order_id, point_id: expected.asset_id,
    amount: expected.amount, payee_account_id: expected.payee_id, status: "succeeded", transaction_id: "example-transaction",
  } satisfies ProviderIntent;

  it("binds the provider intent, merchant order, asset, payee and locked amount", () => {
    expect(matchesIntent(record, expected)).toBe(true);
    for (const changes of [
      { id: "other" }, { external_order_id: "other" }, { point_id: "other" },
      { payee_account_id: "other" }, { payee_account_id: null }, { amount: "11" },
    ]) expect(matchesIntent({ ...record, ...changes }, expected)).toBe(false);
    expect(matchesIntent({ ...record, payee_account_id: undefined }, { ...expected, payee_id: null })).toBe(true);
  });

  it("accepts a sandbox record that omits the payee but still rejects a different one", () => {
    const sandbox = { ...expected, mode: "sandbox" as const };
    expect(matchesIntent({ ...record, payee_account_id: undefined }, sandbox)).toBe(true);
    expect(matchesIntent({ ...record, payee_account_id: null }, sandbox)).toBe(true);
    expect(matchesIntent({ ...record, payee_account_id: "other" }, sandbox)).toBe(false);
    expect(matchesIntent({ ...record, payee_account_id: undefined }, expected)).toBe(false);
  });

  it("accepts a checkout URL only at the configured origin and checkout path", () => {
    const origin = "https://cashier.example.invalid";
    const path = "/point-checkout/";
    expect(checkoutUrl(origin + path + "example", origin, path)).toBe(origin + path + "example");
    for (const value of [
      "https://other.example.invalid/point-checkout/example", origin + "/unexpected/example",
      origin + path + "%2fexample", origin + path + "example/extra",
      "https://user@cashier.example.invalid/point-checkout/example",
    ]) expect(checkoutUrl(value, origin, path)).toBeNull();
  });

  it("accepts the signed checkout token as one path segment", () => {
    const origin = "https://cashier.example.invalid";
    const path = "/point-checkout/";
    const token = "fixture-id.fixture-expiry.fixture-signature";
    expect(checkoutUrl(origin + path + token, origin, path)).toBe(origin + path + token);
    for (const bad of ["fixture..signature", "fixture.%2fsignature", "fixture.signature/extra"]) {
      expect(checkoutUrl(origin + path + bad, origin, path)).toBeNull();
    }
  });

  it("requires succeeded status and a non-blank transaction identifier", () => {
    expect(confirmedTransaction(record)).toBe(record.transaction_id);
    for (const status of ["pending", "expired", "canceled"] as const) {
      expect(confirmedTransaction({ ...record, status })).toBeUndefined();
    }
    for (const transaction_id of [undefined, null, "", " "]) {
      expect(confirmedTransaction({ ...record, transaction_id })).toBeUndefined();
    }
  });

  it("rounds the reference CNY conversion to whole points", () => {
    expect([1234, 1235, 2000].map((total) => calculatedPoints(total, 10))).toEqual([123, 124, 200]);
  });
});
