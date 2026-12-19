import "server-only";
import type { RicePoints } from "@/lib/adapters/types";
import { minute, type IntentRow, type ProviderIntent } from "../model";

export const mockAsset = "rice-demo-fixture";
export const mockPayee = "rice-payee-fixture";
export const mockPath = "/rice/point-checkout/";

export function mockCreate(id: string, row: IntentRow, origin: string, fault: string | undefined, now: Date): ProviderIntent {
  const expiredReplay = fault === "create-response-lost" && row.attempt === 1 &&
    now.getTime() >= row.created_at.getTime() + 30 * minute;
  return {
    id, external_order_id: row.external_order_id, point_id: mockAsset, amount: row.amount ?? "",
    payee_account_id: fault === "wrong-create-payee" ? "other-payee" : mockPayee,
    status: expiredReplay ? "expired" : "pending",
    checkout_url: expiredReplay ? undefined : new URL(
      (fault === "wrong-path" ? "/invalid/" : mockPath) + id,
      fault === "wrong-origin" ? "https://rice-mismatch.invalid" : origin,
    ).href,
  };
}

export async function mockLookup(implementation: RicePoints, row: IntentRow, now: Date, fault: string | undefined): Promise<ProviderIntent> {
  if (fault === "lookup-unavailable") throw new Error("Simulated Rice lookup outage.");
  const id = row.provider_id ?? "";
  await implementation.lookupIntent(id);
  const succeeded = fault !== undefined && ["succeeded", "wrong-amount", "wrong-asset", "wrong-payee",
    "wrong-external-order", "wrong-intent-id", "missing-transaction"].includes(fault);
  return {
    id: fault === "wrong-intent-id" ? "other-intent" : id,
    external_order_id: fault === "wrong-external-order" ? "other-order" : row.external_order_id,
    point_id: fault === "wrong-asset" ? "other-asset" : mockAsset,
    amount: fault === "wrong-amount" ? String(BigInt(row.amount ?? "0") + 1n) : row.amount ?? "",
    payee_account_id: fault === "wrong-payee" ? "other-payee" : mockPayee,
    status: succeeded ? "succeeded" : (fault !== "pending" &&
      now.getTime() >= row.created_at.getTime() + 30 * minute ? "expired" : "pending"),
    transaction_id: succeeded && fault !== "missing-transaction" ? "transaction-" + id : null,
  };
}
