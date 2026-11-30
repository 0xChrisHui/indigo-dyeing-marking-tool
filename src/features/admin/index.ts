import type { AdminIdentity } from "@/lib/adapters/admin-auth";

// Public entry point for admin.

// Placeholder until the admin module is delivered. The foundation's adminIdentity() hands the value of the cookie
// indigo_session to this function. The module replaces it with a lookup in its own sessions table that returns the
// identity of a live session and null for an unknown, expired, rotated or revoked one. Never throw for a bad token.
export async function readAdminSession(token: string): Promise<AdminIdentity | null> {
  void token;
  return null;
}
