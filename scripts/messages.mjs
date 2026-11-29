import { readFileSync, writeFileSync } from "node:fs";
import { Converter } from "opencc-js";

const modules = JSON.parse(readFileSync("docs/modules.json", "utf8")).modules;
const convert = Converter({ from: "cn", to: "hk" });
function transform(value) {
  if (typeof value === "string") return convert(value);
  if (Array.isArray(value)) return value.map(transform);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, field]) => [key, transform(field)]));
}
const check = process.argv.includes("--check");
for (const { id } of modules) {
  const directory = "src/features/" + id + "/messages/";
  const traditional = JSON.stringify(transform(JSON.parse(readFileSync(directory + "zh.json", "utf8"))), null, 2) + "\n";
  const path = directory + "zh-Hant.json";
  if (check) {
    if (readFileSync(path, "utf8") !== traditional) throw new Error("Run corepack pnpm messages to regenerate " + path);
  } else {
    writeFileSync(path, traditional);
  }
}
