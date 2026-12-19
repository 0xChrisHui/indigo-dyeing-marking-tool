import { requireStaff } from "@/features/admin/access";
import { RecordAction } from "@/features/admin/components/actions";
import { button } from "@/features/admin/components/controls";
import { Workspace } from "@/features/admin/components/layout";
import { withdrawalsFor } from "@/features/admin/records";

const pending = <><p>Awaiting maintainer confirmation</p>
  <button type="button" disabled className={button}>Confirm deletion</button></>;

export default async function WithdrawalsPage() {
  const records = await withdrawalsFor(await requireStaff());
  return <Workspace title="Withdrawals">
    {records.length === 0 && <p>No uploads awaiting action.</p>}
    <ul className="space-y-3">{records.map((record) => <li key={record.uploadId} className="space-y-2 rounded border p-4">
      <p className="break-all font-mono text-sm">{record.uploadId}</p>
      {record.requestedAt ? pending : <RecordAction label="Buyer withdrawal" confirmation={pending}
        path={"/admin/withdrawals/records/" + record.uploadId + "/request"} />}
    </li>)}</ul>
  </Workspace>;
}
