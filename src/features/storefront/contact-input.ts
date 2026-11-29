import { z } from "zod";

export const contactLimits = { email: 254, message: 2000, bytes: 16_384 };

export const contactInput = z.strictObject({
  email: z.string().trim().max(contactLimits.email).pipe(z.email()),
  message: z.string().trim().min(1).max(contactLimits.message).refine((value) => !value.includes("\0")),
});

export type ContactInput = z.infer<typeof contactInput>;
