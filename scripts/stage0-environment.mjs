// Mode selection and manifest checks shared by check-stage0.mjs and its tests.
export function selectMode(values, fromFile) {
  if (fromFile) return "mock-worker";
  if (values.VERCEL_ENV === "production") return "production";
  if (values.VERCEL_ENV === "preview") return values.TARGET_KIND === "manual-test" ? "manual-test" : "preview";
  return "mock-worker";
}

// Returns the problems for one mode as names only. Production also needs TARGET_KIND=production, because the
// runtime refuses the production deployment otherwise; other modes keep the required/forbidden rules unchanged.
export function checkMode(manifest, values, mode) {
  const rules = manifest.modes[mode];
  const missing = rules.required.filter((name) => !values[name]);
  const unexpected = rules.forbidden.filter((name) => Boolean(values[name]));
  const wrong = mode === "production" && values.TARGET_KIND && values.TARGET_KIND !== "production" ? ["TARGET_KIND"] : [];
  return { missing, unexpected, wrong };
}
