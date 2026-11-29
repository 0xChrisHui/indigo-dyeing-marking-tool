import { expect, test } from "@playwright/test";
import { delivered } from "../support/delivered";

if (delivered("checkout")) {
  test("checkout:shipping", async ({ request }) => {
    const quote = await request.get("/api/shipping/quote?region=cn&country=CN&cnDestination=mainland&category=scarf&quantity=1");
    expect(quote.status()).toBe(200);
    expect(await quote.json()).toMatchObject({ currency: "CNY", domesticLeg: 2000, internationalLeg: 0, total: 2000 });
    const hongKong = await request.get("/api/shipping/quote?region=cn&country=HK&cnDestination=hong-kong&category=t-shirt&quantity=2");
    expect(hongKong.status()).toBe(200);
    expect(await hongKong.json()).toMatchObject({ currency: "CNY", domesticLeg: 2000, internationalLeg: 0, total: 2000 });
  });
}
