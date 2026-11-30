import { expect, type Page } from "@playwright/test";
import { open } from "../../support/acceptance";

export async function startGuestCheckout(page: Page) {
  // Use the normal preview mutation to establish the guest session in the disposable test schema.
  const preview = await page.request.post("/api/customize/previews", {
    data: { region: "us", source: "sample", id: "fixture-rings" },
  });
  expect(preview.ok()).toBe(true);
  const data = await preview.json();
  expect(data.preview?.state).toBe("ready");
  await open(page, "/us/checkout?previewId=" + data.preview.id);
}

export async function prepareSubmission(page: Page) {
  for (const name of [
    "I understand the preview is an illustration",
    "I have the right to use this image",
    "I understand duties and import taxes are my responsibility",
  ]) {
    await page.getByRole("checkbox", { name, exact: true }).check();
  }
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("buyer@example.invalid");
  const submit = page.getByRole("button", { name: "Place order", exact: true });
  await expect(submit).toBeEnabled();
  return submit;
}
