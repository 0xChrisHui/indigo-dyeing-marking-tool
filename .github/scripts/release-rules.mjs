// Pure rules for a maintainer-merged main pull request that reaches integration as a merge commit.
// `changed` is a list of [status, path] pairs from git diff --name-status against the first parent.
// Returns the release owner ("none" or "foundation"), or undefined when the change is not accepted.
export function classifyMainMerge(headRef, changed) {
  const migrations = changed.filter(([, path]) => path.startsWith("supabase/migrations/"));
  if (changed.some(([, path]) => path === "src/lib/database.types.ts")) return undefined;
  if (migrations.length === 0) return "none";
  const foundationFix = /^fix\/foundation-[1-9][0-9]*$/.test(headRef) &&
    migrations.every(([status, path]) => status === "A" && /^supabase\/migrations\/\d{14}_foundation_(?!schema\.sql$)[a-z0-9_]+\.sql$/.test(path));
  return foundationFix ? "foundation" : undefined;
}
