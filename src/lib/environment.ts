import manifest from "../../env.manifest.json";
import { assertSafety } from "./adapters/config";

type Env = Readonly<Record<string, string | undefined>>;
export function runtimeMode(env: Env): keyof typeof manifest.modes {
  if (env.VERCEL_ENV === "production") return "production";
  if (env.VERCEL_ENV === "preview") return env.TARGET_KIND === "manual-test" ? "manual-test" : "preview";
  return env.TARGET_KIND === "test" || env.TARGET_KIND === "mock-worker" ? "mock-worker" : "local-dev";
}

export function validateEnvironment(env: Env) {
  const mode = runtimeMode(env);
  const rules = manifest.modes[mode];
  const missing = rules.required.filter((name) => !env[name]);
  const forbidden = rules.forbidden.filter((name) => Boolean(env[name]));
  assertSafety(env);
  if (missing.length || forbidden.length) {
    throw new Error(`Environment ${mode}: required ${missing.join(", ") || "none"}; prohibited ${forbidden.join(", ") || "none"}.`);
  }
  if (mode === "preview" && env.TARGET_KIND !== "test") throw new Error("Set TARGET_KIND=test on automatic previews.");
  if (mode === "production") throw new Error("The production runtime is disabled during stage 0.");
  if (env.DATABASE_URL && env.VERCEL_ENV) assertNeonTarget(env);
  return { mode, version: manifest.version };
}

export function assertNeonTarget(env: Env): URL {
  let url: URL;
  try {
    url = new URL(env.DATABASE_URL ?? "");
  } catch {
    throw new Error("Set a valid pooled database connection.");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error("Use a PostgreSQL connection.");
  if (!env.VERCEL_ENV && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && url.username === "test_web") return url;
  if (env.VERCEL_ENV !== "preview" || !env.EXPECTED_NEON_POOLED_HOST || url.hostname !== env.EXPECTED_NEON_POOLED_HOST ||
    !/-pooler\.[a-z0-9.-]+\.neon\.tech$/.test(url.hostname) || url.username !== "test_web" ||
    !env.EXPECTED_NEON_DATABASE || url.pathname !== "/" + env.EXPECTED_NEON_DATABASE || !["require", "verify-full"].includes(url.searchParams.get("sslmode") ?? "")
  ) throw new Error("Use the expected isolated Neon pooled host, database and test_web identity.");
  return url;
}
