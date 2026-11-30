import "server-only";
import type { AdminAuth } from "@/lib/adapters/admin-auth";
import { readAdminSession } from "../../sessions";
import { begin, complete } from "./flow";

export const semi: AdminAuth = {
  session: (token) => token ? readAdminSession(token) : Promise.resolve(null),
  begin,
  complete,
};
