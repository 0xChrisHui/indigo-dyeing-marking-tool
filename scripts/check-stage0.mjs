import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { checkMode, selectMode } from "./stage0-environment.mjs";

const manifest = JSON.parse(readFileSync(new URL("../env.manifest.json", import.meta.url), "utf8"));
const fromFile = process.argv[2] === "--env-file";
const values = fromFile ? parseEnv(readFileSync(process.argv[3], "utf8")) : process.env;
const mode = selectMode(values, fromFile);
const names = Object.keys(manifest.variables);
const template = parseEnv(readFileSync(new URL("../.env.example", import.meta.url), "utf8"));
if (names.some((name) => !(name in template)) || Object.keys(template).some((name) => !names.includes(name) || template[name])) {
  throw new Error("Synchronize .env.example with env.manifest.json and leave values blank.");
}
const { missing, unexpected, wrong } = checkMode(manifest, values, mode);
if (missing.length || unexpected.length || wrong.length) {
  throw new Error("Environment " + mode + "; required: " + missing.join(", ") + "; prohibited: " + unexpected.join(", ") +
    (wrong.length ? "; wrong value: " + wrong.join(", ") : ""));
}
console.log("Environment manifest v" + manifest.version + " validated for " + mode + ".");
