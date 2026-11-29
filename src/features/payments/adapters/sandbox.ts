import type { Adapters } from "@/lib/adapters/types";

// Install reviewed sandbox adapters here when this module is delivered.
export const sandboxAdapters: Partial<Pick<Adapters, "payments-intl" | "payments-crypto" | "chain-verifier">> = {};
