import { authorizeJobs } from "@/lib/access";
import { privateJson, missing } from "@/features/customize/http";
import { scanAlerts } from "@/features/admin/alerts";

export async function POST(request: Request) {
  if (!authorizeJobs(request)) return missing();
  return privateJson({ created: await scanAlerts(new Date()) });
}
