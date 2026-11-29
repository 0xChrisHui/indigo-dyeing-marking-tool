import Link from "next/link";
import { notFound } from "next/navigation";
import { adminIdentity } from "@/lib/access";
import { withDatabase } from "@/lib/db/server";
import { adapterDiagnostics } from "@/lib/adapters/resolver";

export default async function DebugPage() {
  if (process.env.VERCEL_ENV === "production" || (await adminIdentity())?.role !== "admin") notFound();
  const diagnostics = await adapterDiagnostics();
  const records = process.env.DATABASE_URL ? await withDatabase({ kind: "admin" }, async (db) => {
    const tasks = await db.query("select id, task_type, status, attempts, last_error, created_at from tasks order by created_at desc limit 30");
    const notifications = await db.query(`select id, kind, severity, task_id, created_at,
      case when kind in ('mock_email','mock_notification') then '***' end as recipient from notifications_outbox order by created_at desc limit 30`);
    const records = await db.query("select id, event_kind, subject_id, created_at from audit_log order by created_at desc limit 30");
    return { tasks: tasks.rows, notifications: notifications.rows, records: records.rows };
  }) : { tasks: [], notifications: [], records: [] };
  return <main><h1>Diagnostics</h1><Link href="/api/foundation/draft-pack">Download example draft pack</Link><pre>{JSON.stringify({ ...diagnostics, ...records }, null, 2)}</pre></main>;
}
