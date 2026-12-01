import { expect, test } from "@playwright/test";
import { getCatalogTiers } from "../../../config/site";
import { open } from "../../support/acceptance";
import { pageErrors } from "../../support/assertions";

const description = (page: import("@playwright/test").Page) => page.locator('meta[name="description"]');

test("gives every storefront page its own title and description in each region language", async ({ page }) => {
  const cases = [
    { path: "/cn", title: "蓝染工坊", description: "手工染制，按需定制。" },
    { path: "/cn/products", title: "蓝染系列 · 蓝染工坊", description: "选购手工蓝染、下单后制作的商品。" },
    { path: "/cn/products/sample-t-shirt", title: "蓝染 T 恤 · 蓝染工坊", description: "选购手工蓝染、下单后制作的商品。" },
    { path: "/cn/contact", title: "联系客服 · 蓝染工坊", description: "预计在 24 小时内人工回复。非服务时间也可留言。" },
    { path: "/cn/terms", title: "条款 · 蓝染工坊", description: "待法务确认" },
    { path: "/us", title: "Indigo workshop", description: "Hand-dyed textiles made to order." },
    { path: "/us/products", title: "Indigo collection · Indigo workshop", description: "Explore made-to-order pieces dyed by hand with indigo." },
    { path: "/us/products/sample-scarf", title: "Indigo scarf · Indigo workshop", description: "Explore made-to-order pieces dyed by hand with indigo." },
    { path: "/us/contact", title: "Contact · Indigo workshop", description: "We aim to reply within 24 hours. You can leave a message outside service hours." },
    { path: "/us/report", title: "Report a problem · Indigo workshop", description: "Use the contact page to flag a problem or request a review of content." },
    { path: "/me", title: "ورشة النيلة", description: "منسوجات مصبوغة يدوياً حسب الطلب." },
    { path: "/me/products", title: "Indigo collection · Indigo workshop", description: "Explore made-to-order pieces dyed by hand with indigo." },
    { path: "/latam", title: "Taller de índigo", description: "Textiles teñidos a mano por encargo." },
  ];
  for (const expected of cases) {
    await open(page, expected.path);
    await expect(page, expected.path).toHaveTitle(expected.title);
    await expect(description(page), expected.path).toHaveAttribute("content", expected.description);
  }
});

test("keeps hreflang alternates and the noindex rule on the pages that already had them", async ({ page }) => {
  for (const path of ["/us", "/us/products/sample-scarf"]) {
    await open(page, path);
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute("href", `/global${path.slice(3)}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  }
  await open(page, "/us/terms");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("keeps English fallback copy left to right on Arabic pages", async ({ page }, info) => {
  const errors = pageErrors(page);
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("Expected a configured viewport");
  const viewports = info.project.name === "mobile" ? [viewport, { width: 844, height: 390 }] : [viewport];
  const [standard] = getCatalogTiers("scarf", "me");
  const amount = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(standard.usdCents / 100);
  const priceName = new RegExp(`^\\p{Cf}*${amount.replace(".", "\\.")}\\s+US\\$\\p{Cf}*$`, "u");
  for (const size of viewports) {
    await page.setViewportSize(size);
    await open(page, "/me");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("link", { name: "Contact", exact: true })).toHaveAttribute("dir", "ltr");
    await open(page, "/me/products");
    await expect(page.getByRole("heading", { name: "Indigo collection", level: 1 })).toHaveAttribute("dir", "ltr");
    await expect(page.getByText("Explore made-to-order pieces", { exact: false }).locator("xpath=..")).toHaveAttribute("dir", "ltr");
    await open(page, "/me/products/sample-scarf");
    await expect(page.getByRole("article")).toHaveAttribute("dir", "ltr");
    const price = page.getByRole("table", { name: "Price tiers" }).getByRole("cell", { name: priceName });
    await expect(price).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await open(page, "/me/contact");
    await expect(page.getByRole("heading", { name: "Contact", level: 1 }).locator("xpath=..")).toHaveAttribute("dir", "ltr");
    await open(page, "/me/terms");
    await expect(page.getByRole("article")).toHaveAttribute("dir", "ltr");
    await expect(page.getByRole("navigation", { name: "Legal" }).locator("xpath=..")).toHaveAttribute("dir", "ltr");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  }
  // Left-to-right regions never get a forced direction on their copy.
  await open(page, "/us/terms");
  await expect(page.getByRole("article")).not.toHaveAttribute("dir", /.+/);
  expect(errors).toEqual([]);
});

test("loads the product picture right away at high priority", async ({ page }) => {
  await open(page, "/us/products/sample-scarf");
  const picture = page.getByRole("img", { name: "Example · Indigo rings", exact: true });
  await expect(picture).toHaveAttribute("loading", "eager");
  await expect(picture).toHaveAttribute("fetchpriority", "high");
});
