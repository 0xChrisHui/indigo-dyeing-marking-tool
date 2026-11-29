import { appendFileSync } from "node:fs";
import { maxTokenSeconds, mintToken } from "../../src/lib/acceptance/token.ts";

// Runs from a trusted main checkout and is the only step that receives ACCEPTANCE_SIGNING_SECRET. It exports the
// minted token to later steps; the signing secret itself never reaches the steps that execute pull request code.
const secret = process.env.ACCEPTANCE_SIGNING_SECRET;
const revision = process.env.DEPLOYMENT_SHA ?? "";
const target = process.env.GITHUB_ENV;

if (!secret) {
  console.log("::notice::ACCEPTANCE_SIGNING_SECRET is not configured; fixture endpoints will stay closed.");
} else {
  if (!target) throw new Error("Run this step inside a workflow.");
  const issuedAt = Math.floor(Date.now() / 1000);
  // "*": the acceptance suite also runs every already delivered module's fixtures, not only the changed one.
  const token = mintToken(secret, { modules: "*", sha: revision, iat: issuedAt, exp: issuedAt + maxTokenSeconds });
  console.log("::add-mask::" + token);
  appendFileSync(target, "ACCEPTANCE_TOKEN=" + token + "\n");
}
