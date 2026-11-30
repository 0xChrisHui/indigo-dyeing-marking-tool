import { expect } from "@playwright/test";
import { moduleTest, open } from "../../support/acceptance";
import { checkPage, pageErrors } from "../../support/assertions";

const test = moduleTest("rice-points");

test("the order detail reminds a buyer to return from an open Rice checkout", async ({ page, seed }, info) => {
  const fixture = await seed();
  const orderId = fixture.id("order");
  const orderPath = "/cn/orders/" + orderId;
  const errors = pageErrors(page);
  await fixture.signIn(page.request, "buyer-a");

  const notice = page.getByRole("main").getByText('付款完成后，请点击稻米页面上的"返回应用"回到本站', { exact: true });
  await open(page, orderPath);
  await expect(notice).toHaveCount(0);
  const created = await page.request.post("/api/rice/intents", {
    data: { orderId, refundAcknowledged: true },
    maxRedirects: 0,
  });
  expect(created.status()).toBe(303);

  await open(page, orderPath);
  await expect(notice).toBeVisible();
  await checkPage(page, info, errors);
});
