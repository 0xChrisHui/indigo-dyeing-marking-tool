// The maintainer must review future testnet receiving addresses in a PR.
export const testAssets = {
  sepolia: { chainId: "11155111", asset: "USDC", contract: null, address: null, confirmations: 2 },
  "bitcoin-testnet3": { chainId: "testnet3", asset: "BTC", contract: null, address: null, confirmations: 2 },
} as const;
