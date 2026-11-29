import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const reportDirectories = ["playwright-report", "test-results"];
if (secret) {
  const values = [secret, encodeURIComponent(secret), Buffer.from(secret).toString("base64")];
  for (const directory of reportDirectories) {
    if (!existsSync(directory)) continue;
    for (const file of readdirSync(directory, { recursive: true, withFileTypes: true })) {
      if (!file.isFile()) continue;
      const content = readFileSync(join(file.parentPath, file.name));
      if (values.some((value) => content.includes(value))) throw new Error("Remove deployment credentials from acceptance output before uploading it.");
    }
  }
}
