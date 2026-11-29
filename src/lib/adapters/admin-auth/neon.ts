import type { AdminAuth } from "./index";

export const neon: AdminAuth = {
  async session() { return null; },
  async begin() { throw new Error("Configure the reviewed neon implementation first."); },
  async complete() { throw new Error("Configure the reviewed neon implementation first."); },
};
