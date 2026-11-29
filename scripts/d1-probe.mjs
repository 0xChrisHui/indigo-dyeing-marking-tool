import { readFileSync } from "node:fs";
import { assertMockApplication, assertTarget } from "../e2e/support/assert-target.ts";

const manifest = JSON.parse(readFileSync(new URL("../env.manifest.json", import.meta.url), "utf8"));
if (process.argv[2] !== "schema") throw new Error("Use the schema probe on an approved test deployment.");
const evidence = JSON.parse(readFileSync("deployment-evidence.json", "utf8"));
const origin = assertTarget(process.env, evidence);
await assertMockApplication(origin, process.env);
const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const response = await fetch(origin + "/api/foundation/schema", {
  headers: secret ? { "x-vercel-protection-bypass": secret } : {},
  redirect: "error", signal: AbortSignal.timeout(15_000),
});
if (response.status !== 204) throw new Error("Complete the trusted test schema migration before acceptance.");
console.log("Validated schema resource from manifest v" + manifest.version + ": " + manifest.resources.neon.schema);
