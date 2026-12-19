import Link from "next/link";
import type { ReactNode } from "react";

const entries = [
  ["/admin/orders", "Orders"], ["/admin/settings", "Settings"], ["/admin/leads", "Leads"],
  ["/admin/withdrawals", "Withdrawals"], ["/admin/library", "Library"],
  ["/admin/instagram", "Instagram"], ["/admin/payments", "Payments"],
] as const;

export function Workspace({ title, children }: { title: string; children: ReactNode }) {
  return <div className="mx-auto max-w-5xl space-y-7 px-4 py-6 sm:px-8">
    <nav aria-label="Administration" className="flex flex-wrap gap-x-4 gap-y-2 border-b pb-4 text-sm">
      <Link href="/admin" className="font-semibold underline">Administration</Link>
      {entries.map(([url, label]) => <Link key={url} href={url} className="underline">{label}</Link>)}
    </nav>
    <h1 className="text-3xl font-semibold">{title}</h1>
    {children}
  </div>;
}
