// Pure, so the health route and the database layer share one definition without pulling in the database driver.
// An automatic test preview may run in a disposable per-revision schema. The mode is opt-in, never applies to
// production or manual-test, and is matched exactly (GitHub compares strings case-insensitively, the application does not).
export function usesDisposableSchema(env: Readonly<Record<string, string | undefined>> = process.env) {
  return env.ACCEPTANCE_SCHEMA_MODE === "disposable" && env.TARGET_KIND === "test" && env.VERCEL_ENV === "preview";
}
