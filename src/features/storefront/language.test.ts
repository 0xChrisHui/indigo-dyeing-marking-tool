import { expect, it } from "vitest";
import { copyAttributes } from "./language";

it("sets a direction only when the copy runs the other way from the page", () => {
  expect(copyAttributes("ar", "en")).toEqual({ lang: "en", dir: "ltr" });
  expect(copyAttributes("es", "en")).toEqual({ lang: "en", dir: undefined });
  expect(copyAttributes("zh", "zh")).toEqual({ lang: "zh", dir: undefined });
  expect(copyAttributes("ar", "ar")).toEqual({ lang: "ar", dir: undefined });
});
