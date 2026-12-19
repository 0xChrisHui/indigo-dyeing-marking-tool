import { expect, it } from "vitest";
import { orderStatus } from "@/lib/contracts";
import { paymentHref } from "./pay-link";

const id = "11111111-1111-1111-1111-111111111111";

it("links an order that is waiting for payment to the pay page of the same region", () => {
  expect(paymentHref("global", id, "pending_payment")).toBe("/global/pay?orderId=" + id);
  expect(paymentHref("cn", id, "pending_payment")).toBe("/cn/pay?orderId=" + id);
});

it("offers no payment link once the order has left the waiting state", () => {
  for (const status of orderStatus.options.filter((value) => value !== "pending_payment")) {
    expect(paymentHref("global", id, status), status).toBeNull();
  }
});

it("encodes the order id so it cannot add query parameters", () => {
  expect(paymentHref("global", "a&b=c", "pending_payment")).toBe("/global/pay?orderId=a%26b%3Dc");
});
