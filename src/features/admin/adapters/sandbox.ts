import "server-only";
import { z } from "zod";
import { productionAdapter } from "@/lib/adapters/config";
import { externalFetch } from "@/lib/adapters/resolver";
import type { Notification } from "@/lib/contracts";
import type { Adapters } from "@/lib/adapters/types";

const botOrigin = "https://api.telegram.org";

function telegramConfig() {
  const live = productionAdapter("notify", process.env);
  if (!live && (process.env.TARGET_KIND !== "manual-test" || process.env.VERCEL_ENV === "production")) return null;
  const token = z.string().regex(/^\d{1,20}:[A-Za-z0-9_-]{20,100}$/).safeParse(process.env.TELEGRAM_BOT_TOKEN).data;
  const chat = z.string().regex(/^-?\d{1,20}$/).safeParse(process.env.TELEGRAM_CHAT_ID).data;
  try {
    const base = new URL(process.env.TELEGRAM_API_ORIGIN ?? "");
    if (token && chat && base.protocol === "https:" && base.href === base.origin + "/" && (!live || base.origin === botOrigin)) return { base, token, chat };
  } catch {
    // An unconfigured manual window uses the outbox.
  }
  return null;
}

// Two alert shapes may leave the system: a payment waiting for confirmation, and a failed task. Both carry only
// identifiers and counts, never request bodies, buyer data or error text.
export const taskFailedKind = "task_failed";
export function alertText(notice: Notification): string | null {
  if (notice.kind === "paid_unconfirmed" && z.uuid().safeParse(notice.orderId).success) return "Payment awaits confirmation: " + notice.orderId;
  if (notice.kind === taskFailedKind && z.uuid().safeParse(notice.taskId).success && /^[a-z0-9._ =:-]{1,120}$/.test(notice.summary)) {
    return "Task failed: " + notice.taskId + " (" + notice.summary + ")";
  }
  return null;
}

const telegram = telegramConfig();
export const sandboxAdapters: Partial<Pick<Adapters, "notify">> = telegram ? {
  notify: {
    async send(notice) {
      const text = alertText(notice);
      if (!text) throw new Error("The alert cannot be delivered.");
      try {
        const response = await externalFetch("notify", new URL("/bot" + telegram.token + "/sendMessage", telegram.base),
          telegram.base.origin, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: telegram.chat, text }),
            signal: AbortSignal.timeout(8000), cache: "no-store",
          });
        if (!response.ok) throw new Error();
        const delivered = z.object({ ok: z.literal(true), result: z.object({ message_id: z.int().positive() }) })
          .parse(await response.json());
        return String(delivered.result.message_id);
      } catch {
        throw new Error("The alert could not be delivered.");
      }
    },
  },
} : {};
