import type { Adapters } from "@/lib/adapters/types";
import { assertTestChain } from "@/lib/adapters/config";
import { chainSandbox } from "./chain";
import { stripeSandbox } from "./stripe";

export const sandboxAdapters: Partial<Pick<Adapters, "payments-intl" | "payments-crypto" | "chain-verifier">> = {
  ...(process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_") && process.env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_")
    ? { "payments-intl": stripeSandbox }
    : {}),
  ...(process.env.CRYPTO_RPC_URL ? { "chain-verifier": chainSandbox } : {}),
  "payments-crypto": { async selectNetwork(chain) { assertTestChain(chain, process.env); return chain; } },
};
