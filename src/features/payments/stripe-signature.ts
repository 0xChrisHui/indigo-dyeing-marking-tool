import Stripe from "stripe";

export function verifyStripe(payload: Buffer, signature: string, secret: string, now: Date) {
  const timestamps = signature.split(",").filter((item) => item.trimStart().startsWith("t="));
  const timestamp = timestamps[0]?.trim().slice(2);
  if (timestamps.length !== 1 || !/^\d{1,12}$/.test(timestamp ?? "") ||
      Math.abs(Math.floor(now.getTime() / 1000) - Number(timestamp)) > 300) throw new Error("Invalid signature timestamp.");
  return Stripe.webhooks.constructEvent(payload, signature, secret, 300, undefined, now.getTime());
}
