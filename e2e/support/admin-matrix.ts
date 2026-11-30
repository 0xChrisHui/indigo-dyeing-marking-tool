import type { AcceptanceFixture, Actor } from "./acceptance";

export const actors: readonly Actor[] = ["admin", "maker-a", "maker-b", "buyer-a", "buyer-b", "guest"];

type Entry = {
  method: "GET" | "POST" | "PATCH";
  path: string;
  allowed: readonly Actor[];
  data?: Record<string, unknown>;
  success?: number;
};

export function adminMatrix(fixture: AcceptanceFixture): Entry[] {
  const staff: Actor[] = ["admin", "maker-a", "maker-b"];
  // 2026-11-30 maintainer decision: a maker has the same permissions as the admin (plan 4.7 and 6.8).
  const admin: Actor[] = staff;
  const a = fixture.id("order");
  const b = fixture.id("order2");
  const operations = [
    { method: "GET", path: "/admin", allowed: staff },
    ...["orders", "settings", "leads", "withdrawals"].map((section): Entry =>
      ({ method: "GET", path: "/admin/" + section, allowed: section === "orders" ? staff : admin })),
    { method: "GET", path: "/admin/orders/" + a, allowed: staff },
    { method: "GET", path: "/api/admin/orders", allowed: staff },
    { method: "GET", path: "/api/admin/orders/" + a, allowed: staff },
    { method: "GET", path: "/api/admin/orders/" + a + "/media", allowed: staff },
    { method: "GET", path: "/api/admin/settings", allowed: admin },
    { method: "GET", path: "/admin/leads/records", allowed: admin },
    { method: "GET", path: "/admin/withdrawals/records", allowed: admin },
    { method: "GET", path: "/api/orders/" + a, allowed: ["buyer-a"] },
    { method: "GET", path: "/api/orders/" + b, allowed: ["buyer-b"] },
    { method: "GET", path: "/api/customize/uploads/" + fixture.id("upload"), allowed: ["buyer-a"] },
    { method: "GET", path: "/api/customize/previews/" + fixture.id("preview"), allowed: ["buyer-a"] },
    { method: "PATCH", path: "/api/admin/settings", allowed: admin, data: { cnShippingFlat: 2100 } },
    { method: "PATCH", path: "/api/admin/settings/shipping-rates/US", allowed: admin, data: { centsPerKg: 1900 } },
    { method: "POST", path: "/api/admin/orders/" + b + "/ship", allowed: staff,
      data: { expectedVersion: 1, carrier: "Synthetic carrier", trackingNumber: "TEST-456" } },
    { method: "POST", path: "/api/orders/" + a + "/cancel", allowed: ["buyer-a"], data: { expectedVersion: 1 } },
    { method: "POST", path: "/admin/leads/records/" + fixture.id("lead") + "/delete", allowed: admin },
    { method: "POST", path: "/admin/leads/records/" + fixture.id("lead") + "/restore", allowed: admin },
    { method: "POST", path: "/admin/withdrawals/records/" + fixture.id("upload") + "/request", allowed: admin },
  ] satisfies Entry[];
  return operations;
}
