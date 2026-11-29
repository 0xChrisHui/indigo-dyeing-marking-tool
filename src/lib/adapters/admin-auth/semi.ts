import type { AdminAuth } from "./index";

export const semi: AdminAuth = {
  async session() { return null; },
  async begin() { throw new Error("Configure the reviewed semi implementation first."); },
  async complete() { throw new Error("Configure the reviewed semi implementation first."); },
};
