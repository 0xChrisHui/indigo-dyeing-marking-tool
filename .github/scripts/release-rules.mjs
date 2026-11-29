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
