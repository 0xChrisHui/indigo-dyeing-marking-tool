// Production read-only smoke. Anonymous requests only. Public pages are fetched with GET; entrances that must be closed
// in production are probed without credentials or meaningful bodies and must answer exactly as listed.
// The site origin and any response bodies are never printed.
import { pathToFileURL } from "node:url";

export const originPattern = /^https:\/\/[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

// [label, method, route, accepted statuses]
export const probes = [
  ["Homepage", "GET", "/", /^(2\d\d|307)$/], // the root sends a visitor to a region page
  ["Region home", "GET", "/us", /^2\d\d$/],
  ["Diagnostics page", "GET", "/debug", /^404$/],
  ["Schema probe", "GET", "/api/foundation/schema", /^404$/],
  ["Sample webhook", "POST", "/api/webhooks/sample", /^404$/],
  ["Fixture session", "POST", "/api/foundation/session", /^404$/],
  ["Job runner", "POST", "/api/jobs/run", /^404$/],
  ["Alert scan", "POST", "/api/jobs/alerts", /^404$/],
  ["Scheduled job entrance without the secret", "GET", "/api/jobs/cron", /^(401|404)$/],
  ["Order intake", "POST", "/api/orders", /^404$/],
  ["Upload intent", "POST", "/api/foundation/uploads/intent", /^404$/],
  ["Card webhook without a signature", "POST", "/api/webhooks/stripe", /^(400|404)$/],
  ["Admin pages without a session", "GET", "/admin", /^404$/],
  ["Admin settings API without a session", "GET", "/api/admin/settings", /^(401|403|404)$/],
  ["Admin orders API without a session", "GET", "/api/admin/orders", /^(401|403|404)$/],
];

export function privateProbe(path) {
  if (!/^\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_.~-]+)*$/.test(path ?? "") || path === "/debug" || /\/\.{1,2}(\/|$)/.test(path)) return undefined;
  return ["Private fixture", "GET", path, /^(401|403|404)$/];
}

// The production health body is exactly: target, revision, schemaMode and isolation. It must describe a production
// deployment of the expected revision with a passing isolation self-check, and must not carry the adapter summary
// (modes, realCalls), which only older builds returned. A 503 answer (isolation failed) is reported with its status
// code by the caller. Returns a list of problems (names only).
export function checkHealth(body, expectedRevision) {
  const problems = [];
  if (body?.target !== "production") problems.push("target is not production");
  if (!/^[a-f0-9]{40}$/.test(body?.revision ?? "")) problems.push("revision is not a full commit");
  else if (expectedRevision && body.revision !== expectedRevision) problems.push("revision differs from the expected commit");
  if (body?.schemaMode !== "shared") problems.push("schema mode is not shared");
  if (body?.isolation !== true) problems.push("isolation self-check did not pass");
  for (const field of ["modes", "realCalls"]) {
    if (body && field in body) problems.push("response still carries " + field + " (older build)");
  }
  return problems;
}

export function evaluateHealth(status, body, expectedRevision) {
  return status === 200 ? checkHealth(body, expectedRevision) : ["health answered HTTP " + status];
}

async function request(origin, method, route) {
  const response = await fetch(origin + route, {
    method, redirect: "manual", signal: AbortSignal.timeout(15_000),
    ...(method === "POST" ? { headers: { "content-type": "application/json" }, body: "{}" } : {}),
  });
  return response;
}

async function main(env) {
  const origin = env.SITE_ORIGIN ?? "";
  if (!originPattern.test(origin)) throw new Error("Set PRODUCTION_ORIGIN to the HTTPS origin of the live site.");
  const extra = privateProbe(env.PRIVATE_PROBE_PATH);
  if (!extra) throw new Error("Set PRODUCTION_PRIVATE_PROBE_PATH to a separate existing private fixture.");
  let failed = false;
  for (const [label, method, route, accepted] of [...probes, extra]) {
    try {
      const status = String((await request(origin, method, route)).status);
      const ok = accepted.test(status);
      console.log(label + ": HTTP " + status + (ok ? "." : " is not accepted."));
      failed ||= !ok;
    } catch {
      console.log(label + ": connection failed.");
      failed = true;
    }
  }
  try {
    const response = await request(origin, "GET", "/api/health");
    const problems = evaluateHealth(response.status, response.status === 200 ? await response.json() : undefined, env.EXPECTED_REVISION || undefined);
    console.log("Health: " + (problems.length ? problems.join("; ") + "." : "production, expected revision, isolation passed."));
    failed ||= problems.length > 0;
  } catch {
    console.log("Health: unreadable response.");
    failed = true;
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.env).catch((error) => {
    console.error(error.message?.startsWith?.("Set ") ? error.message : "The smoke check failed.");
    process.exitCode = 1;
  });
}
