import { readFileSync } from "node:fs";
import { assertMockApplication, assertTarget, type Deployment } from "./assert-target";

export default async function setup() {
  const evidence: Deployment | undefined = process.env.CI
    ? JSON.parse(readFileSync("deployment-evidence.json", "utf8"))
    : undefined;
  await assertMockApplication(assertTarget(process.env, evidence), process.env);
}
