// Pure rules for a maintainer-merged main pull request that reaches integration as a merge commit.
// `changed` is a list of [status, path] pairs from git diff --name-status against the first parent.
// Returns "none", "foundation" or "types" (the release owner / kind), or undefined when the change is not accepted.
const generatedTypes = "src/lib/database.types.ts";

export function classifyMainMerge(headRef, changed) {
  const migrations = changed.filter(([, path]) => path.startsWith("supabase/migrations/"));
  if (changed.some(([, path]) => path === generatedTypes)) {
    // A types-only change, from a foundation fix branch or from integration itself (bringing the types-only
    // synchronisation that was merged there into main). The release chain still compares the committed types
    // with the schema the trusted rehearsal generated, so a wrong file is rejected later.
    const only = changed.length === 1 && changed[0][0] === "M" && changed[0][1] === generatedTypes;
    return only && (headRef === "integration" || /^fix\/foundation-[1-9][0-9]*$/.test(headRef)) ? "types" : undefined;
  }
  if (migrations.length === 0) return "none";
  const foundationFix = /^fix\/foundation-[1-9][0-9]*$/.test(headRef) &&
    migrations.every(([status, path]) => status === "A" && /^supabase\/migrations\/\d{14}_foundation_(?!schema\.sql$)[a-z0-9_]+\.sql$/.test(path));
  return foundationFix ? "foundation" : undefined;
}

// Locked data files a maintainer may correct on integration through a fix/foundation-N pull request, because module
// branches cannot touch them and main/integration may already have diverged. The change must be exactly one
// modification of exactly one listed file; the maintainer merge is checked by the caller.
// src/lib/crypto/addresses.ts holds the testnet asset whitelist and receiving addresses; plan 13.1 requires every
// change to it to be a maintainer-approved pull request, and a module branch cannot touch src/lib.
export const lockedDataFiles = ["e2e/support/labels.ts", "src/lib/crypto/addresses.ts"];

export function isLockedDataFix(headRef, nameStatus) {
  return /^fix\/foundation-[1-9][0-9]*$/.test(headRef) && lockedDataFiles.some((file) => nameStatus === "M\t" + file);
}

// A foundation sync: a maintainer-merged fix/foundation-N pull request into integration whose every change adds or
// modifies an ordinary file with content that is byte-identical to a version already on main. Main is the reviewed
// source of truth, so identical content needs no second review. The database migrations and the generated types never
// qualify. Under .github only the flat script and workflow files and protected-paths.txt qualify (a maintainer-reviewed
// main change to the pipeline reaches integration byte for byte, which is how a production pipeline change that already
// passed review on main is mirrored); every other .github path, such as rulesets or code owners, never does. The number
// of files is bounded.
const pipelineFile = /^\.github\/(?:(?:scripts|workflows)\/[^/]+|protected-paths\.txt)$/;
const syncExcluded = [(path) => /^\.github(?:\/|$)/i.test(path) && !pipelineFile.test(path), (path) => /^supabase\/migrations\//.test(path), (path) => /^src\/lib\/database\.types\.ts$/.test(path)];
export const maxSyncFiles = 80;

// `changes` is a list of [status, path, blob, mode]; onMain(path, blob) says whether that exact blob is a version of the
// path on main.
export function isMainSync(headRef, changes, onMain) {
  if (!/^fix\/foundation-[1-9][0-9]*$/.test(headRef) || changes.length === 0 || changes.length > maxSyncFiles) return false;
  return changes.every(([status, path, blob, mode]) => (status === "A" || status === "M") && mode === "100644" &&
    !syncExcluded.some((rule) => rule(path)) && onMain(path, blob));
}

// Production migration evidence: the pull request must be a maintainer-merged, in-repository pull request into main,
// the requested SHA must already be contained in that merge, and the maintainer must have confirmed this exact SHA
// independently (a repository variable set separately from the dispatch). A test-only green status is checked by the
// caller; this function holds the identity rules so they can be tested without GitHub.
export function isProductionRelease({ pr, ref, maintainer, repository, reviewedSha, containedInMerge }) {
  const full = /^[a-f0-9]{40}$/;
  return Boolean(maintainer) && full.test(ref ?? "") && reviewedSha === ref && containedInMerge === true &&
    pr?.base?.ref === "main" && Boolean(pr.merged_at) && pr.head?.repo?.full_name === repository &&
    pr.merged_by?.login === maintainer && full.test(pr.merge_commit_sha ?? "");
}
