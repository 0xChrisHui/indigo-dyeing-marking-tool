// Keccak-256 for EIP-55. A lowercase Ethereum address fits in one 136-byte block.
const rounds = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const shifts = [
  0, 1, 62, 28, 27,
  36, 44, 6, 55, 20,
  3, 10, 43, 25, 39,
  41, 45, 15, 21, 8,
  18, 2, 61, 56, 14,
].map(BigInt);

const lane = (values: bigint[], index: number) => values[index] ?? 0n;

function rotate(lane: bigint, offset: bigint) {
  return BigInt.asUintN(64, (lane << offset) | (lane >> (64n - offset)));
}

export function addressDigest(address: string) {
  const padding = Buffer.alloc(136);
  const length = padding.write(address, "ascii");
  padding[length] = 1;
  padding[135] = 0x80;
  const state = Array.from({ length: 25 }, (_, index) => index < 17 ? padding.readBigUInt64LE(index * 8) : 0n);
  for (const constant of rounds) {
    const parity = Array.from({ length: 5 }, (_, x) => lane(state, x) ^ lane(state, x + 5) ^ lane(state, x + 10) ^ lane(state, x + 15) ^ lane(state, x + 20));
    const permuted = Array<bigint>(25);
    for (let index = 0; index < 25; index++) {
      const x = index % 5;
      const y = Math.floor(index / 5);
      const adjusted = lane(state, index) ^ lane(parity, (x + 4) % 5) ^ rotate(lane(parity, (x + 1) % 5), 1n);
      permuted[y + 5 * ((2 * x + 3 * y) % 5)] = rotate(adjusted, lane(shifts, index));
    }
    for (let index = 0; index < 25; index++) {
      const x = index % 5;
      const row = index - x;
      state[index] = lane(permuted, index) ^ (~lane(permuted, row + (x + 1) % 5) & lane(permuted, row + (x + 2) % 5));
    }
    state[0] = lane(state, 0) ^ constant;
  }
  const digest = Buffer.alloc(32);
  for (let index = 0; index < 4; index++) digest.writeBigUInt64LE(lane(state, index), index * 8);
  return digest.toString("hex");
}
