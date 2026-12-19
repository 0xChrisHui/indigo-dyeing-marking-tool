import "server-only";
import { z } from "zod";
import { externalFetch } from "@/lib/adapters/resolver";
import type { ChainTransaction, ChainVerifier, TestChain } from "@/lib/adapters/chain-verifier";
import { mockChainVerifier } from "@/lib/adapters/chain-verifier/mock";
import { testAssets } from "@/lib/crypto/addresses";
import { normalizeAddress, validAddress } from "../address";

export type Transfer = ChainTransaction & { sender: string | null };
const hex = z.string().regex(/^0x[0-9a-f]+$/i);
const timestamp = z.int().positive();
const hashValue = z.string().regex(/^(?:0x)?[0-9a-f]{64}$/i);
const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const transactionReceipt = z.object({
  transactionHash: hashValue, blockHash: hashValue, blockNumber: hex, status: z.literal("0x1"),
  logs: z.array(z.object({ address: z.string(), data: hex, topics: z.array(hex), removed: z.boolean().optional() })),
});
const blockShape = z.object({ hash: hashValue, number: hex, timestamp: hex });
const btcTransaction = z.object({
  txid: hashValue, confirmations: z.int().positive(), blocktime: timestamp,
  vin: z.array(z.object({ prevout: z.object({ scriptPubKey: z.object({ address: z.string().optional() }) }).optional() })),
  vout: z.array(z.object({ value: z.number().nonnegative(), scriptPubKey: z.object({ address: z.string().optional() }) })),
});

export function rpcConfigured(chain: TestChain) {
  return process.env.CRYPTO_CHAIN === chain && Boolean(process.env.CRYPTO_RPC_URL);
}

export function placeholderAddress(chain: TestChain) {
  const address = testAssets[chain].address;
  return chain === "sepolia" ? /^0x0{36}dead$/i.test(address) : /^tb1q{33}/.test(address);
}

async function rpc(method: string, params: readonly unknown[]) {
  const url = new URL(process.env.CRYPTO_RPC_URL ?? "");
  const response = await externalFetch("chain-verifier", url, url.origin, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!response.ok) throw new Error("Testnet RPC unavailable.");
  const output = z.object({ result: z.unknown(), error: z.unknown().optional() }).parse(await response.json());
  if (output.error) throw new Error("Testnet RPC rejected the request.");
  return output.result;
}

async function sepolia(hash: string, address: string): Promise<Transfer | null> {
  const chainId = hex.parse(await rpc("eth_chainId", []));
  if (BigInt(chainId).toString() !== testAssets.sepolia.chainId) throw new Error("Expected Sepolia.");
  const raw = await rpc("eth_getTransactionReceipt", [hash]);
  const parsed = transactionReceipt.safeParse(raw);
  if (!parsed.success || parsed.data.transactionHash.toLowerCase() !== hash) return null;
  const receipt = parsed.data;
  const target = address.toLowerCase();
  const matches = receipt.logs.filter(({ address: contract, topics, removed, data }) => !removed &&
    contract.toLowerCase() === testAssets.sepolia.contract.toLowerCase() && topics.length === 3 &&
    topics[0]?.toLowerCase() === transferTopic && topics[2]?.toLowerCase() === "0x" + target.slice(2).padStart(64, "0") &&
    /^0x0{24}[a-f0-9]{40}$/i.test(topics[1] ?? "") && /^0x[a-f0-9]{64}$/i.test(data));
  if (matches.length !== 1) return null;
  const transfer = matches[0];
  if (!transfer) return null;
  const [result, head] = await Promise.all([rpc("eth_getBlockByNumber", [receipt.blockNumber, false]), rpc("eth_blockNumber", [])]);
  const block = blockShape.parse(result);
  if (block.hash !== receipt.blockHash || block.number !== receipt.blockNumber) return null;
  return { chain: "sepolia", asset: "USDC", contract: testAssets.sepolia.contract, address,
    sender: "0x" + transfer.topics[1]?.slice(-40).toLowerCase(),
    amountAtomic: BigInt(transfer.data), blockTime: Number(BigInt(block.timestamp)) * 1000,
    confirmations: Number(BigInt(hex.parse(head)) - BigInt(block.number) + 1n) };
}

async function bitcoin(hash: string, address: string): Promise<Transfer | null> {
  const info = z.object({ chain: z.literal("test") }).parse(await rpc("getblockchaininfo", []));
  if (info.chain !== "test") return null;
  const parsed = btcTransaction.safeParse(await rpc("getrawtransaction", [hash, 2]));
  if (!parsed.success || parsed.data.txid.toLowerCase() !== hash) return null;
  const tx = parsed.data;
  let amountAtomic = 0n;
  for (const output of tx.vout) {
    const target = output.scriptPubKey.address;
    if (target && normalizeAddress("bitcoin-testnet3", target) === address) {
      amountAtomic += BigInt(output.value.toFixed(8).replace(".", ""));
    }
  }
  if (!amountAtomic) return null;
  const senders = tx.vin.map((input) => input.prevout?.scriptPubKey.address);
  const sender = senders[0] && senders.every((item) => item === senders[0]) ? senders[0] : null;
  return { chain: "bitcoin-testnet3", asset: "BTC", contract: null, address, sender, amountAtomic,
    blockTime: tx.blocktime * 1000, confirmations: tx.confirmations };
}

export async function readTransfer(chain: TestChain, hash: string, address: string) {
  if (!rpcConfigured(chain) || placeholderAddress(chain) || !validAddress(chain, normalizeAddress(chain, address))) return null;
  return chain === "sepolia" ? sepolia(hash, address) : bitcoin(hash, address);
}

export const chainSandbox: ChainVerifier = {
  async verify(hash, quote) {
    const transaction = await readTransfer(quote.chain, hash, quote.address);
    return mockChainVerifier(transaction ? { [hash]: transaction } : {}).verify(hash, quote);
  },
};
