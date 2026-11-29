import { readFileSync } from "node:fs";

export function delivered(id: string): boolean {
  const entry: { delivered?: unknown } = JSON.parse(readFileSync("e2e/acceptance/delivered/" + id + ".json", "utf8"));
  return entry.delivered === true;
}
