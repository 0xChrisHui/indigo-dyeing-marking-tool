import { createHash } from "node:crypto";
import { parseIdentity, type RunIdentity } from "./runs";

// A module whose acceptance fixture has to drive another module's routes (admin drives checkout and customize) registers a
// separate run for each of them, because a run id is bound to exactly one module. This derives that run from the
// caller's own run, deterministically, so the same pair always yields the same ids and the clean-up can find them again.
// The result has the same synthetic shape as any run (e2e-<uuid>, fixture-<uuid>), so every existing check applies.
function uuidFrom(seed: string) {
  const hex = createHash("sha256").update(seed).digest("hex");
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-4" + hex.slice(13, 16) + "-" + variant + hex.slice(17, 20) + "-" + hex.slice(20, 32);
}

export function deriveRun(identity: RunIdentity, moduleId: string): RunIdentity {
  if (!parseIdentity(identity)) throw new Error("Derive runs only from a synthetic run identity.");
  // The run registry stores the module name in a column limited to 40 characters.
  if (moduleId.length > 40 || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(moduleId)) throw new Error("Derive runs only for a module id.");
  return {
    runId: "e2e-" + uuidFrom("run:" + identity.runId + ":" + moduleId),
    owner: "fixture-" + uuidFrom("owner:" + identity.runId + ":" + identity.owner + ":" + moduleId),
  };
}
