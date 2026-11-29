// The maintainer must review future testnet receiving addresses in a PR.
//
// PLACEHOLDERS (F1, automatic acceptance with synthetic transactions only): the receiving addresses below are not
// controlled by anyone and must be replaced by maintainer-controlled testnet addresses before the manual test window.
// - sepolia: the well-known burn address; testnet funds sent there are unrecoverable.
// - bitcoin-testnet3: a valid bech32 address whose witness program is 20 zero bytes, so no key can exist for it.
// The Sepolia USDC contract is Circle's official testnet token (https://developers.circle.com/stablecoins/usdc-contract-addresses).
export const testAssets = {
  sepolia: {
    chainId: "11155111", asset: "USDC", contract: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
    address: "0x000000000000000000000000000000000000dEaD", confirmations: 2,
  },
  "bitcoin-testnet3": {
    chainId: "testnet3", asset: "BTC", contract: null,
    address: "tb1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq0l98cr", confirmations: 2,
  },
} as const;
