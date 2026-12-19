export const adapterNames = [
  "payments-intl", "payments-crypto", "chain-verifier", "rice-points", "image-gen", "moderation",
  "email", "notify", "instagram", "geo", "llm", "admin-auth",
] as const;
export type AdapterName = (typeof adapterNames)[number];
export type AdapterMode = "mock" | "sandbox";
type Environment = Readonly<Record<string, string | undefined>>;

export function assertSafety(env: Environment): void {
  if (env.RICE_ASSET_KIND === "real" && (env.ALLOW_REAL_RICE !== "true" || env.TARGET_KIND === "test" || env.TARGET_KIND === "manual-test")) {
    throw new Error("ALLOW_REAL_RICE is required outside automated and manual test targets.");
  }
  if (env.CRYPTO_CHAIN) assertTestChain(env.CRYPTO_CHAIN, env);
}

export function assertTestChain(chain: string, env: Environment): asserts chain is "sepolia" | "bitcoin-testnet3" {
  if (chain === "sepolia" || chain === "bitcoin-testnet3") return;
  if (env.ALLOW_MAINNET !== "true") throw new Error("ALLOW_MAINNET is closed. Use an approved test network.");
  throw new Error("Only approved test networks are implemented.");
}

// The controlled launch has no buyers, payments or uploads. Production reaches exactly two real services: the
// administrators' Semi sign-in and the operations alert channel. Everything else stays on its mock.
const productionAdapters: readonly AdapterName[] = ["admin-auth", "notify"];

export function productionAdapter(name: AdapterName, env: Environment): boolean {
  return env.VERCEL_ENV === "production" && env.TARGET_KIND === "production" && productionAdapters.includes(name);
}

export function adapterMode(name: AdapterName, env: Environment): AdapterMode {
  if (productionAdapter(name, env)) return "sandbox";
  if (env.TARGET_KIND !== "manual-test" || env.VERCEL_ENV === "production") return "mock";
  if (name === "rice-points" && (env.RICE_ASSET_KIND ?? "demo") !== "demo") return "mock";
  const key = "ADAPTER_" + name.toUpperCase().replaceAll("-", "_");
  return env[key] === "sandbox" ? "sandbox" : "mock";
}
