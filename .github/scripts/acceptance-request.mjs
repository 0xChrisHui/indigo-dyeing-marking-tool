import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// The collect workflow (no secrets, runs on pull_request_target) leaves a small request file next to the migration
// data. The trusted workflow that holds the database credentials reads it as data and re-checks every claim against
// the live pull request before it touches a slot.
const shaPattern = /^[a-f0-9]{40}$/;

// Returns { act: false } for a request that is stale or does not match the live pull request, so a newer push or a
// forged file can never build or release a slot. Throws for a malformed request.
export function validateRequest(meta, pull, repository) {
  if (!meta || !["build", "release"].includes(meta.kind) || typeof meta.sha !== "string" || !shaPattern.test(meta.sha) ||
      !Number.isInteger(meta.pr) || meta.pr < 1) {
    throw new Error("Malformed acceptance request.");
  }
  if (pull?.number !== meta.pr || pull.head?.repo?.full_name !== repository || pull.base?.ref !== "integration") {
    throw new Error("The request does not match an in-repository pull request into integration.");
  }
  // Only the pull request's current head counts; earlier heads simply expire with their lease.
  if (pull.head.sha !== meta.sha) return { act: false, reason: "The pull request head moved on." };
  if (meta.kind === "build" && pull.state !== "open") return { act: false, reason: "The pull request is not open." };
  if (meta.kind === "release" && pull.state !== "closed") return { act: false, reason: "The pull request is still open." };
  return { act: true, kind: meta.kind, sha: meta.sha };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const directory = process.argv[2];
    const repository = process.env.GITHUB_REPOSITORY;
    const meta = JSON.parse(readFileSync(directory + "/meta.json", "utf8"));
    const pull = JSON.parse(execFileSync("gh", ["api", "--method", "GET", "repos/" + repository + "/pulls/" + meta.pr], {
      encoding: "utf8", timeout: 30_000,
    }));
    const result = validateRequest(meta, pull, repository);
    if (!result.act) console.log("Skipping: " + result.reason);
    appendFileSync(process.env.GITHUB_OUTPUT, "act=" + result.act + "\nkind=" + (result.kind ?? "") + "\nsha=" + (result.sha ?? "") + "\n");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
