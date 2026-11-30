import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { adapterMode } from "@/lib/adapters/config";
import { externalFetch } from "@/lib/adapters/resolver";
import type { Adapters } from "@/lib/adapters/types";
import type { RegionKey } from "@/lib/contracts";
import { confirmationLookupPath } from "../lookup";

export const confirmationTemplate = "order_confirmation";
// Any change to the copy requires a new version and explicit approval.
const templateVersion = "order-confirmation-v1";
const address = z.email();
const delivery = z.object({ id: z.uuid() });

export type CheckoutEmail = Parameters<Adapters["email"]["send"]>[0] & {
  lookup?: { region: RegionKey; orderId: string };
};

function httpsOrigin(value: string | undefined) {
  const url = URL.parse(value?.trim() ?? "");
  return url?.protocol === "https:" && url.href === url.origin + "/" ? url.origin : null;
}

function configuration() {
  if (adapterMode("email", process.env) !== "sandbox" ||
      process.env.CHECKOUT_EMAIL_TEMPLATE_APPROVAL !== templateVersion) return null;

  const key = process.env.RESEND_API_KEY?.trim();
  const from = address.safeParse(process.env.RESEND_FROM_EMAIL?.trim()).data;
  const recipients = z.array(address).nonempty().safeParse(
    process.env.RESEND_ALLOWED_RECIPIENTS?.split(",").map((value) => value.trim()),
  ).data;
  const apiOrigin = httpsOrigin(process.env.RESEND_API_ORIGIN);
  const checkoutOrigin = httpsOrigin(process.env.CHECKOUT_EMAIL_ORIGIN);
  if (!key || !from || !recipients || !apiOrigin || !checkoutOrigin) return null;
  return { key, from, recipients, apiOrigin, checkoutOrigin };
}

function resend(config: NonNullable<ReturnType<typeof configuration>>) {
  return {
    async send({ recipient, template, idempotencyKey, lookup }: CheckoutEmail) {
      if (!config.recipients.includes(recipient) || template !== confirmationTemplate || !lookup) {
        // Match the shared Mock delivery ID. Manual-test Mock does not write an outbox row.
        return "fixture-" + createHash("sha256").update("email:" + idempotencyKey).digest("hex").slice(0, 24);
      }

      try {
        const link = new URL(confirmationLookupPath(lookup.region, lookup.orderId), config.checkoutOrigin).href;
        const response = await externalFetch("email", new URL("/emails", config.apiOrigin), config.apiOrigin, {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(8_000),
          headers: {
            Authorization: "Bearer " + config.key,
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            from: config.from,
            to: [recipient],
            subject: "订单确认 / Order confirmation",
            text: "我们已收到您的订单。请使用下方的一次性链接查单。链接在下单后 24 小时内有效。\n\n" +
              "We received your order. You can look up your order using the one-time link below. " +
              "The link expires 24 hours after the order was placed.\n\n" + link,
          }),
        });
        if (response.ok) {
          const result = delivery.safeParse(await response.json());
          if (result.success) return result.data.id;
        }
      } catch {
        // Provider and transport errors may contain request data.
      }
      throw new Error("Order confirmation email could not be sent.");
    },
  } satisfies Adapters["email"];
}

export const sandboxAdapters = {
  get email() {
    const config = configuration();
    return config ? resend(config) : null;
  },
};
