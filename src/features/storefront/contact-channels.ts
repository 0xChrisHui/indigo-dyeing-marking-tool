import "server-only";
import { cache } from "react";
import { z } from "zod";
import { withDatabase } from "@/lib/db/server";

const email = z.email().max(254);
const phone = z.string().regex(/^[1-9][0-9]{6,14}$/);

type ContactChannels = { email?: string; whatsapp?: string; hours?: string };

export const contactChannels = cache(async (): Promise<ContactChannels> => {
  const available = process.env.TARGET_KIND === "manual-test";
  if (!available || !process.env.DATABASE_URL) return {};
  return withDatabase({ kind: "guest" }, async (db) => {
    const result = await db.query<{ setting_key: string; value: unknown }>(
      "select setting_key, value from settings where setting_key = any($1::text[])",
      [["storefront_contact_email", "storefront_whatsapp", "storefront_contact_hours"]],
    );
    const values = new Map(result.rows.map(({ setting_key, value }) => [setting_key, value]));
    return {
      email: email.safeParse(values.get("storefront_contact_email")).data,
      whatsapp: phone.safeParse(values.get("storefront_whatsapp")).data,
      hours: z.string().trim().min(1).max(200).safeParse(values.get("storefront_contact_hours")).data,
    };
  });
});
