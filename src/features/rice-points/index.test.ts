import { expect, it } from "vitest";
import { RiceMethod } from "./index";

it("renders nothing until the rice-points module replaces the placeholder", () => {
  expect(RiceMethod({ region: "cn" })).toBeNull();
  expect(RiceMethod({ region: "cn", orderId: "11111111-1111-4111-8111-111111111111" })).toBeNull();
  expect(RiceMethod({ region: "eu" })).toBeNull();
});
