import { expect, test } from "@playwright/test";
import { checkPage, pageErrors } from "../../support/assertions";
import { moduleTest, open } from "../../support/acceptance";

const write = moduleTest("storefront");

test("serves the complete catalog in the Middle East region", async ({ page }, info) => {
  const errors = pageErrors(page);
  await open(page, "/me/products");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  for (const name of ["Indigo scarf", "Indigo T-shirt", "Indigo canvas tote"]) {
    await page.getByRole("link", { name, exact: true }).click();
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(page.getByRole("table", { name: "Price tiers" }).getByRole("row")).toHaveCount(3);
    await expect(page.getByRole("list", { name: "Sizes" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Customize this piece" })).toHaveAttribute("href", /^\/me\/customize\?product=sample-/);
    await page.getByRole("link", { name: "Indigo collection" }).click();
  }
  await page.getByRole("link", { name: "Indigo canvas tote" }).click();
  await checkPage(page, info, errors);
  await page.setViewportSize({ width: 844, height: 390 });
  await checkPage(page, info, errors);
});

test("rejects malformed, cross-origin and out-of-region contact requests", async ({ request }) => {
  const input = { email: "buyer@example.invalid", message: "Example" };
  const invalid = await request.post("/cn/contact/message", { data: { ...input, email: "invalid" } });
  expect(invalid.status()).toBe(400);
  const foreign = await request.post("/cn/contact/message", { headers: { Origin: "https://example.invalid" }, data: input });
  expect(foreign.status()).toBe(403);
  expect((await request.post("/me/contact/message", { data: input })).status()).toBe(404);
  expect((await request.post("/me/contact/acceptance", { data: input })).status()).toBe(404);
});

write("enforces the contact limit during concurrent submissions", async ({ page, seed }, info) => {
  const errors = pageErrors(page);
  const fixture = await seed({ contactLimit: 2 });
  await fixture.signIn(page.request, "guest");
  await open(page, "/cn/contact");
  await checkPage(page, info, errors);
  const responses = await Promise.all(Array.from({ length: 5 }, (_, index) =>
    page.request.post("/cn/contact/message", {
      data: { email: `buyer-${index}@example.invalid`, message: `Synthetic concurrent contact ${index}` },
    }),
  ));
  expect(responses.map((response) => response.status()).sort()).toEqual([201, 201, 429, 429, 429]);
  const state = await fixture.state<{ messages: { id: string; body: string }[] }>();
  expect(state.messages).toHaveLength(2);
});
