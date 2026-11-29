import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { branchOwner, migrationName, validTimestamp } from "./guard.mjs";

// Reads migration files from a pull request or integration checkout as plain data. Nothing from the checkout is
// executed; the output directory is handed to the trusted slot builder, which validates every statement again.
const prefix = "supabase/migrations/";
const shaPattern = /^[a-f0-9]{40}$/;

// A module pull request may only add migration files named for its own module.
export function checkAdditions(changes, headBranch) {
  // A run report changes only docs/run-report.md. Its preview still needs a slot, but it may add no migration.
  if (/^report\/\d{4}-\d{2}-\d{2}$/.test(headBranch)) {
    if (changes.length) throw new Error("A report branch may not change migrations.");
    return;
  }
  const owner = branchOwner(headBranch);
  if (!owner || owner === "foundation") throw new Error("Build acceptance schemas only for module branches.");
  for (const [status, path] of changes) {
    const name = path.startsWith(prefix) ? path.slice(prefix.length) : "";
    const match = migrationName.exec(name);
    if (status !== "A" || !match || !validTimestamp(match[1]) || match[2] !== owner) {
      throw new Error("Only add migrations named for this module: " + path);
    }
  }
}

function git(directory, ...args) {
  return execFileSync("git", ["-C", directory, ...args], { encoding: "utf8", maxBuffer: 32 * 1024 ** 2, timeout: 60_000 });
}

export function collect({ directory, base, head, headBranch, output }) {
  if (![head, ...(base ? [base] : [])].every((value) => shaPattern.test(value))) throw new Error("Use full commit SHAs.");
  if (base) {
    const mergeBase = git(directory, "merge-base", base, head).trim();
    const raw = git(directory, "diff", "--name-status", "--no-renames", "-z", mergeBase, head, "--", prefix).split("\0").filter(Boolean);
    const changes = [];
    for (let index = 0; index < raw.length; index += 2) changes.push([raw[index], raw[index + 1]]);
    checkAdditions(changes, headBranch);
  }
  const entries = git(directory, "ls-tree", "-rz", head, "--", prefix).split("\0").filter(Boolean);
  mkdirSync(output, { recursive: true });
  const names = [];
  for (const entry of entries) {
    const [meta, path] = entry.split("\t");
    if (!meta?.startsWith("100644 blob ") || !path) throw new Error("Migration files must be ordinary files.");
    const name = path.slice(prefix.length);
    if (!migrationName.test(name)) throw new Error("Unexpected migration file: " + name);
    writeFileSync(output + "/" + name, git(directory, "show", head + ":" + path), { mode: 0o600 });
    names.push(name);
  }
  if (!names.length) throw new Error("No migrations found.");
  return names;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [directory, base, head, headBranch, output] = process.argv.slice(2);
    // An empty base means an integration checkout whose release chain was already verified.
    const names = collect({ directory, base: base || undefined, head, headBranch, output });
    console.log("Collected " + names.length + " migrations.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
