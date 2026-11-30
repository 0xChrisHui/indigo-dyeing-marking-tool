import { expect, it, vi } from "vitest";
import { RiceMethod } from "./index";
import { RiceOption } from "./method";

vi.mock("./return-notice", () => ({}));

it("offers Rice only in China, including when the payment page has no order", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  expect(RiceMethod({ region: "cn" })).toMatchObject({ type: RiceOption, props: { orderId: undefined } });
  expect(RiceMethod({ region: "cn", orderId: id })).toMatchObject({ type: RiceOption, props: { orderId: id } });
  for (const region of ["eu", "us", "latam", "me", "global"]) {
    expect(RiceMethod({ region, orderId: id })).toBeNull();
  }
});
