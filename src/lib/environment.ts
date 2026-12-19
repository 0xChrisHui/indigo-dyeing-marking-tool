import manifest from "../../env.manifest.json";
import { assertSafety } from "./adapters/config";

type Env = Readonly<Record<string, string | undefined>>;
export function runtimeMode(env: Env): keyof typeof manifest.modes {
  if (env.VERCEL_ENV === "production") return "production";
  if (env.VERCEL_ENV === "preview") return env.TARGET_KIND === "manual-test" ? "manual-test" : "preview";
  return env.TARGET_KIND === "test" || env.TARGET_KIND === "mock-worker" ? "mock-worker" : "local-dev";
}

// The production deployment, and nothing else, may carry TARGET_KIND=production together with the platform's
// production environment. Any other pairing is a miswired deployment and stops at startup.
export function isProduction(env: Env): boolean {
  return env.VERCEL_ENV === "production" && env.TARGET_KIND === "production";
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
  if ((mode === "production") !== (env.TARGET_KIND === "production")) {
    throw new Error("Set TARGET_KIND=production on the production deployment only.");
  }
  if (mode === "production") assertProduction(env);
  if (env.DATABASE_URL && env.VERCEL_ENV) assertNeonTarget(env);
  return { mode, version: manifest.version };
}

function assertProduction(env: Env) {
  if (env.ADMIN_AUTH_PROVIDER !== "semi") throw new Error("Set ADMIN_AUTH_PROVIDER=semi on the production deployment.");
  if ((env.CRON_SECRET ?? "").length < 16) throw new Error("Use a CRON_SECRET of at least 16 characters.");
  if (env.TELEGRAM_API_ORIGIN !== "https://api.telegram.org/") throw new Error("Use the Telegram Bot API origin.");
  if (!/^\d{1,20}:[A-Za-z0-9_-]{20,100}$/.test(env.TELEGRAM_BOT_TOKEN ?? "") || !/^-?\d{1,20}$/.test(env.TELEGRAM_CHAT_ID ?? "")) {
    throw new Error("Configure the operations alert bot and chat.");
  }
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
  // The production database is a separate Neon project: its pooled host, database and prod_web role are all pinned,
  // and a preview deployment can never use the production role (nor production the test role).
  const production = isProduction(env);
  const allowed = production || (env.VERCEL_ENV === "preview" && env.TARGET_KIND !== "production");
  if (!allowed || !env.EXPECTED_NEON_POOLED_HOST || url.hostname !== env.EXPECTED_NEON_POOLED_HOST ||
    !/-pooler\.[a-z0-9.-]+\.neon\.tech$/.test(url.hostname) || url.username !== (production ? "prod_web" : "test_web") ||
    !env.EXPECTED_NEON_DATABASE || url.pathname !== "/" + env.EXPECTED_NEON_DATABASE || !["require", "verify-full"].includes(url.searchParams.get("sslmode") ?? "")
  ) throw new Error("Use the expected isolated Neon pooled host, database and application identity.");
  return url;
}
