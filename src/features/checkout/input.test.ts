import { expect, it } from "vitest";
import { freeText, hongKong, mainland } from "./input";

const nul = String.fromCharCode(0);
const bell = String.fromCharCode(7);

const mainlandAddress = { recipient: "Li Wei", phone: "13800000000", province: "Zhejiang", city: "Hangzhou", district: "Xihu", detail: "1 Example Road" };
const hongKongAddress = { recipient: "Chan Tai Man", phone: "+85212345678", area: "kowloon", district: "油尖旺區", detail: "1 Example Street" };

it("accepts ordinary address text, including accents, line breaks and tabs", () => {
  expect(freeText(80).safeParse("Rua da Conceição").success).toBe(true);
  expect(freeText(250).safeParse("Flat 3\nBlock B\t2/F").success).toBe(true);
  expect(mainland.safeParse(mainlandAddress).success).toBe(true);
  expect(hongKong.safeParse(hongKongAddress).success).toBe(true);
});

it("refuses a NUL or other control character, which PostgreSQL cannot store in jsonb and would echo in its error", () => {
  expect(freeText(80).safeParse("Li" + nul + "Wei").success).toBe(false);
  expect(freeText(80).safeParse(bell + "ring").success).toBe(false);
  for (const field of ["recipient", "detail", "district", "province", "city"] as const) {
    expect(mainland.safeParse({ ...mainlandAddress, [field]: "x" + nul + "y" }).success, field).toBe(false);
  }
  for (const field of ["recipient", "detail", "district"] as const) {
    expect(hongKong.safeParse({ ...hongKongAddress, [field]: "x" + nul + "y" }).success, field).toBe(false);
  }
});

it("rejects Hong Kong districts outside the selected area", () => {
  for (const district of ["中西區", "沙田區", "unknown"]) {
    expect(hongKong.safeParse({ ...hongKongAddress, district }).success, district).toBe(false);
  }
  expect(hongKong.safeParse({ ...hongKongAddress, area: "new-territories", district: "沙田區" }).success).toBe(true);
});

it("still enforces the length limits and refuses empty text", () => {
  expect(freeText(5).safeParse("123456").success).toBe(false);
  expect(freeText(5).safeParse("   ").success).toBe(false);
});
