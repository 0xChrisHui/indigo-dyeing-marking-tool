import type { ModerationResult, Notification } from "../contracts";
import type { AdminAuth } from "./admin-auth";
import type { ChainVerifier, TestChain } from "./chain-verifier";

export type Intent = { id: string; status: "pending" | "paid" | "expired" };
export interface RicePoints {
  createIntent(input: { orderId: string; points: number; idempotencyKey: string }): Promise<Intent>;
  lookupIntent(id: string): Promise<Intent | null>;
}
export interface Adapters {
  "payments-intl": {
    createIntent(input: { orderId: string; amount: number; currency: string; idempotencyKey: string }): Promise<Intent>;
    lookupIntent(id: string): Promise<Intent | null>;
  };
  "payments-crypto": { selectNetwork(chain: TestChain): Promise<TestChain> };
  "chain-verifier": ChainVerifier;
  "rice-points": RicePoints;
  "image-gen": { generate(input: { prompt: string; seed: number }): Promise<{ imageRoute: string }> };
  moderation: { review(uploadId: string): Promise<ModerationResult> };
  email: { send(input: { recipient: string; template: string; idempotencyKey: string }): Promise<string> };
  notify: { send(input: Notification): Promise<string> };
  instagram: { createDraft(sampleId: string): Promise<string> };
  geo: { country(request: Request): Promise<string | null> };
  llm: { complete(prompt: string): Promise<string> };
  "admin-auth": AdminAuth;
}
