import { createHash } from "node:crypto";
import type { TestChain } from "@/lib/adapters/chain-verifier";
import { addressDigest } from "./keccak";

const abc = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const generators = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
const base58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function witnessAddress(value: string) {
  if (value !== value.toLowerCase() && value !== value.toUpperCase()) return false;
  const address = value.toLowerCase();
  if (!/^tb1[0-9a-z]{7,71}$/.test(address)) return false;
  const data = Array.from(address.slice(3), (letter) => abc.indexOf(letter));
  const version = data[0] ?? -1;
  if (data.includes(-1) || version < 0 || version > 16) return false;
  let checksum = 1;
  for (const digit of [3, 3, 0, 20, 2, ...data]) {
    const top = checksum >>> 25;
    checksum = ((checksum & 0x1ffffff) << 5) ^ digit;
    for (const [index, generator] of generators.entries()) if ((top >>> index) & 1) checksum ^= generator;
  }
  const program = data.slice(1, -6);
  const length = Math.floor(program.length * 5 / 8);
  const padding = program.length * 5 % 8;
  return padding < 5 && ((program.at(-1) ?? 0) & ((1 << padding) - 1)) === 0 &&
    (version === 0 ? checksum === 1 && [20, 32].includes(length) :
      checksum === 0x2bc830a3 && length >= 2 && length <= 40);
}

function legacyAddress(value: string) {
  if (!/^[mn2][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(value)) return false;
  let number = 0n;
  for (const char of value) number = (number * 58n) + BigInt(base58.indexOf(char));
  const hex = number.toString(16);
  const decoded = Buffer.from(hex.length % 2 === 0 ? hex : "0" + hex, "hex");
  if (decoded.length !== 25 || ![0x6f, 0xc4].includes(decoded[0] ?? -1)) return false;
  const hash = createHash("sha256").update(decoded.subarray(0, 21)).digest();
  return createHash("sha256").update(hash).digest().subarray(0, 4).equals(decoded.subarray(21));
}

export function normalizeAddress(chain: TestChain, value: string) {
  return chain === "sepolia" || /^tb1/i.test(value) ? value.toLowerCase() : value;
}

export function validAddress(chain: TestChain, value: string) {
  if (chain === "bitcoin-testnet3") return witnessAddress(value) || legacyAddress(value);
  if (!/^0x[a-fA-F0-9]{40}$/.test(value) || /^0x0{40}$/.test(value)) return false;
  const address = value.slice(2);
  const lower = address.toLowerCase();
  if (address === lower) return true;
  const digest = addressDigest(lower);
  return Array.from(lower).every((char, index) =>
    address[index] === (Number.parseInt(digest.charAt(index), 16) >= 8 ? char.toUpperCase() : char));
}
