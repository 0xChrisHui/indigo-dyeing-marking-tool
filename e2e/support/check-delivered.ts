import { existsSync, readFileSync } from "node:fs";
import { delivered } from "./delivered.ts";

type Requirement = { id: string; viewports: string[]; evidence: string[]; adapterModes: string[] };
type Attachment = { name: string; path?: string; body?: string };
type Result = { status: string; attachments: Attachment[] };
type Spec = { title: string; tests: { projectName: string; status: string; results: Result[] }[] };
type Suite = { suites?: Suite[]; specs?: Spec[] };

function allSpecs(suite: Suite): Spec[] {
  return [...suite.specs ?? [], ...(suite.suites ?? []).flatMap(allSpecs)];
}

function checked(condition: unknown, hint: string): asserts condition {
  if (!condition) throw new Error(hint);
}

const tests: Record<string, Requirement[]> = JSON.parse(readFileSync("e2e/support/required-tests.json", "utf8"));
if (process.env.MODULE_ID) {
  checked(Object.hasOwn(tests, process.env.MODULE_ID) && delivered(process.env.MODULE_ID),
    "Set only this module's delivery flag after passing its required acceptance cases.");
}
const file = process.argv[2] ?? "test-results/report.json";
const report = JSON.parse(readFileSync(file, "utf8"));
const metadata = report.config?.metadata;
const sha = process.env.DEPLOYMENT_SHA ?? "local";
const deploymentId = process.env.DEPLOYMENT_ID ?? "local";
checked(metadata?.sha === sha && metadata?.deploymentId === deploymentId, "Rerun acceptance against the exact checked commit and deployment.");
checked(!process.env.CI || /^[a-f0-9]{40}$/.test(sha), "Supply the approved deployment SHA.");
checked((report.stats?.expected ?? 0) > 0 && (report.stats?.unexpected ?? 1) === 0, "Run the complete acceptance suite successfully.");
const specs = (report.suites as Suite[]).flatMap(allSpecs);
for (const [module, required] of Object.entries(tests)) {
  if (!delivered(module) && module !== "foundation") continue;
  if (process.env.INTEGRATION !== "true" && process.env.MODULE_ID && module !== process.env.MODULE_ID && module !== "foundation") continue;
  let passed = 0;
  for (const requirement of required) {
    checked(requirement.adapterModes.includes(metadata.adapterMode), "Use the approved adapter mode.");
    const matches = specs.filter((spec) => spec.title === requirement.id);
    checked(matches.length === 1, "Collect exactly one case named " + requirement.id);
    for (const viewport of requirement.viewports) {
      const entries = matches[0]?.tests.filter((item) => item.projectName === viewport) ?? [];
      const result = entries[0]?.results.at(-1);
      checked(entries.length === 1 && entries[0]?.status === "expected" && result?.status === "passed",
        "Run and pass " + requirement.id + " in " + viewport + ".");
      for (const name of requirement.evidence) {
        checked(result.attachments.some((attachment) => attachment.name === name && (attachment.body || (attachment.path && existsSync(attachment.path)))),
          "Capture evidence " + name + " for " + requirement.id + ".");
      }
      passed += 1;
    }
  }
  console.log(sha, deploymentId, module, "passed=" + passed, "skipped=0");
}
