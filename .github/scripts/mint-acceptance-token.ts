import { appendFileSync } from "node:fs";
import { maxTokenSeconds, mintToken } from "../../src/lib/acceptance/token.ts";

// Runs from a trusted main checkout and is the only step that receives ACCEPTANCE_SIGNING_KEY (the Ed25519 private
// key). It exports the minted token to later steps; the key itself never reaches the steps that execute pull request
// code, and the previews only hold the public verification key.
const privateKey = process.env.ACCEPTANCE_SIGNING_KEY;
const revision = process.env.DEPLOYMENT_SHA ?? "";
const target = process.env.GITHUB_ENV;

if (!privateKey) {
  // With the disposable mode on, fixture routes need a token, so a missing key must fail the run instead of letting
  // a suite that skips its fixture tests go green. (It must be a repository secret: this job has no environment.)
  if (process.env.ACCEPTANCE_SCHEMA_MODE === "disposable") throw new Error("Configure the repository secret ACCEPTANCE_SIGNING_KEY.");
  console.log("::notice::ACCEPTANCE_SIGNING_KEY is not configured; fixture endpoints will stay closed.");
} else {
  if (!target) throw new Error("Run this step inside a workflow.");
  const issuedAt = Math.floor(Date.now() / 1000);
  // "*": the acceptance suite also runs every already delivered module's fixtures, not only the changed one.
  const token = mintToken(privateKey, { modules: "*", sha: revision, iat: issuedAt, exp: issuedAt + maxTokenSeconds });
  console.log("::add-mask::" + token);
  appendFileSync(target, "ACCEPTANCE_TOKEN=" + token + "\n");
}
