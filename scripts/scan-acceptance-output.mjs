import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Neither the deployment bypass secret nor the scoped acceptance token may reach an uploaded report.
const secrets = [process.env.VERCEL_AUTOMATION_BYPASS_SECRET, process.env.ACCEPTANCE_TOKEN].filter(Boolean);
const reportDirectories = ["playwright-report", "test-results"];
if (secrets.length > 0) {
  const values = secrets.flatMap((secret) => [secret, encodeURIComponent(secret), Buffer.from(secret).toString("base64")]);
  for (const directory of reportDirectories) {
    if (!existsSync(directory)) continue;
    for (const file of readdirSync(directory, { recursive: true, withFileTypes: true })) {
      if (!file.isFile()) continue;
      const content = readFileSync(join(file.parentPath, file.name));
      if (values.some((value) => content.includes(value))) throw new Error("Remove deployment credentials from acceptance output before uploading it.");
    }
  }
}
