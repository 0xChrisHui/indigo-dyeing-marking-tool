import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const manifest = JSON.parse(readFileSync(new URL("../env.manifest.json", import.meta.url), "utf8"));
const fromFile = process.argv[2] === "--env-file";
const values = fromFile ? parseEnv(readFileSync(process.argv[3], "utf8")) : process.env;
const mode = fromFile ? "mock-worker" :
  values.VERCEL_ENV === "production" ? "production" :
    values.VERCEL_ENV === "preview" ? (values.TARGET_KIND === "manual-test" ? "manual-test" : "preview") : "mock-worker";
const rules = manifest.modes[mode];
const names = Object.keys(manifest.variables);
const template = parseEnv(readFileSync(new URL("../.env.example", import.meta.url), "utf8"));
if (names.some((name) => !(name in template)) || Object.keys(template).some((name) => !names.includes(name) || template[name])) {
  throw new Error("Synchronize .env.example with env.manifest.json and leave values blank.");
}
const missing = rules.required.filter((name) => !values[name]);
const unexpected = rules.forbidden.filter((name) => Boolean(values[name]));
if (missing.length || unexpected.length || mode === "production") {
  throw new Error("Environment " + mode + "; required: " + missing.join(", ") + "; prohibited: " + unexpected.join(", "));
}
console.log("Environment manifest v" + manifest.version + " validated for " + mode + ".");
