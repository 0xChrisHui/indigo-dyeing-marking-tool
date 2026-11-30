const microsPerCent = 10_000n;

export function rateMicros(usdPerCoin: number) {
  return Math.round(usdPerCoin * 1_000_000);
}

export function quoteAmounts(cents: number, unitsPerCoin: bigint, microsPerCoin: bigint) {
  const target = BigInt(cents) * microsPerCent * unitsPerCoin;
  return { base: (target + microsPerCoin - 1n) / microsPerCoin, maxTail: 50n * microsPerCent * unitsPerCoin / microsPerCoin };
}
