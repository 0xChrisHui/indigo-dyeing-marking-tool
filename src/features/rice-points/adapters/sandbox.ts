import "server-only";
import { z } from "zod";
import { externalFetch } from "@/lib/adapters/resolver";
import type { RicePoints, Intent } from "@/lib/adapters/types";
import { identifier, providerId, providerIntent, type ProviderIntent } from "../model";

const providerResponse = z.object({ data: providerIntent });

function httpsUrl(value: string | undefined) {
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash ? url : null;
  } catch {
    return null;
  }
}

function configuration() {
  const api = httpsUrl(process.env.RICE_API_BASE_URL);
  const checkout = httpsUrl(process.env.RICE_CHECKOUT_ORIGIN);
  const returned = httpsUrl(process.env.RICE_RETURN_URL);
  const asset = identifier.safeParse(process.env.RICE_POINT_ID).data;
  const payee = identifier.optional().safeParse(process.env.RICE_PAYEE_ACCOUNT_ID || undefined);
  const key = process.env.RICE_PAYMENT_KEY;
  if (!api || api.pathname !== "/" || !checkout || checkout.pathname !== "/" ||
      returned?.pathname !== "/rice/return" || !asset || !payee.success || !key) return null;
  return { api: api.origin, origin: checkout.origin, asset, payee: payee.data ?? null, key };
}

export class Conflict extends Error {}

function summary(record: ProviderIntent): Intent {
  const { id, status } = record;
  return { id, status: status === "succeeded" ? "paid" : status === "pending" ? "pending" : "expired" };
}

function demoAdapter(config: NonNullable<ReturnType<typeof configuration>>) {
  const root = "/v1/payment-intents";
  async function call(path: string, body?: object) {
    const response = await externalFetch("rice-points", new URL(path, config.api), config.api, {
      method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + config.key, ...(body && { "Content-Type": "application/json" }) },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    if (body && response.status === 409) throw new Conflict();
    if (!body && response.status === 404) return null;
    if (!response.ok) throw new Error("Rice provider unavailable.");
    return providerResponse.parse(await response.json()).data;
  }
  return {
    asset: config.asset, payee: config.payee, origin: config.origin,
    async createIntent(input: Parameters<RicePoints["createIntent"]>[0]) {
      const record = await call(root, { external_order_id: input.orderId, amount: String(input.points) });
      if (!record) throw new Error("Rice intent was not created.");
      return { ...summary(record), record };
    },
    async lookupIntent(id: string) {
      const record = await call(root + "/" + providerId.parse(id));
      return record ? { ...summary(record), record } : null;
    },
  } satisfies RicePoints & { asset: string; payee: string | null; origin: string };
}

function installedDemo() {
  const config = configuration();
  return config ? demoAdapter(config) : undefined;
}

export function isDemoAdapter(adapter: RicePoints): adapter is ReturnType<typeof demoAdapter> {
  return "asset" in adapter && "payee" in adapter && "origin" in adapter;
}

export const sandboxAdapters = {
  get "rice-points"() { return installedDemo(); },
};
