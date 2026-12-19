import Link from "next/link";
import { requireStaff } from "@/features/admin/access";
import { RecordAction } from "@/features/admin/components/actions";
import { Workspace } from "@/features/admin/components/layout";
import { leadsFor } from "@/features/admin/records";

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const deleted = (await searchParams).deleted === "true";
  const leads = await leadsFor(await requireStaff(), deleted);
  return <Workspace title={deleted ? "Deleted leads" : "Leads"}>
    <Link className="underline" href={deleted ? "/admin/leads" : "/admin/leads?deleted=true"}>{deleted ? "Active leads" : "Deleted leads"}</Link>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead><tr><th scope="col">Lead</th><th scope="col">Inquiry</th><th scope="col">Action</th></tr></thead>
        <tbody>{leads.map((lead) => <tr key={lead.id} className="border-t">
          <td className="break-all py-3 pr-4">{lead.name}<br />{lead.id}</td>
          <td className="py-3 pr-4">{lead.detail}</td>
          <td><RecordAction label={deleted ? "Restore" : "Delete"}
            path={"/admin/leads/records/" + lead.id + (deleted ? "/restore" : "/delete")} /></td>
        </tr>)}</tbody>
      </table>
    </div>
  </Workspace>;
}
