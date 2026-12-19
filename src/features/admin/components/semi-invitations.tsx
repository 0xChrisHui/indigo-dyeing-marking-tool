"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { Invitation } from "../invitations";
import { button, field } from "./controls";

const endpoint = "/api/admin/settings/semi-invites";
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

type Command = { action: "create"; role: string } | { action: "revoke"; id: string };
type Created = { invitation: Invitation; link: string };
const reference = (id: string) => id.slice(0, 13).replace("-", "");

export function SemiInvitations({ invitations }: { invitations: Invitation[] }) {
  const router = useRouter();
  const [latest, setLatest] = useState<Created>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(command: Command) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
      });
      if (!response.ok) {
        setMessage(command.action === "create" ? "Could not generate an invitation." : "Could not revoke this invitation.");
      } else if (command.action === "create") {
        const created = await response.json() as Created;
        setLatest(created);
        setMessage("Invitation " + reference(created.invitation.id) + " generated. Copy the link before leaving or generating another.");
      } else {
        if (latest?.invitation.id === command.id) setLatest(undefined);
        setMessage("Invitation revoked.");
      }
      router.refresh();
    } catch {
      setMessage("Could not save the invitation change.");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Invitation link copied.");
    } catch {
      setMessage("Select the invitation link to copy it.");
    }
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const role = new FormData(event.currentTarget).get("role");
    if (typeof role === "string") void submit({ action: "create", role });
  }

  return <section aria-labelledby="semi-invitations" className="space-y-3">
    <h2 id="semi-invitations" className="text-xl font-semibold">Semi invitations</h2>
    <p>Each link can be used once and expires after 48 hours.</p>
    <form onSubmit={generate} className="flex flex-wrap items-end gap-3">
      <label className="space-y-1">
        <span>Role</span>
        <select name="role" className={field}>
          <option value="maker">Maker</option>
          <option value="admin">Administrator</option>
        </select>
      </label>
      <button className={button} disabled={busy}>Generate invitation</button>
    </form>
    {latest && <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-0 flex-1 basis-48 space-y-1">
        <span>Invitation link</span>
        <input className={field} value={latest.link} readOnly onFocus={(event) => event.currentTarget.select()} />
      </label>
      <button type="button" className={button} onClick={() => void copyLink(latest.link)}>Copy link</button>
    </div>}
    <p role="status">{message}</p>
    {invitations.length > 0 && <table className="w-full text-left text-sm">
      <caption className="sr-only">Semi invitation history</caption>
      <thead><tr>
        <th scope="col" className="py-2 pr-2">Role</th>
        <th scope="col" className="py-2 pr-2">Status</th>
        <th scope="col" className="py-2 pr-2">Expires (UTC)</th>
        <th scope="col" className="sr-only">Action</th>
      </tr></thead>
      <tbody>{invitations.map(({ id, role, status, expiresAt }) => <tr key={id} className="border-t">
        <td className="py-2 pr-2">
          {role === "admin" ? "Administrator" : "Maker"}
          <span className="block break-all font-mono text-xs">{reference(id)}</span>
        </td>
        <td className="py-2 pr-2">{status}</td>
        <td className="py-2 pr-2"><time dateTime={expiresAt}>{dateFormat.format(new Date(expiresAt))}</time></td>
        <td className="py-2">
          {status === "Active" && <button type="button" className={button} disabled={busy}
            aria-label={"Revoke invitation " + reference(id)}
            onClick={() => void submit({ action: "revoke", id })}>Revoke</button>}
        </td>
      </tr>)}</tbody>
    </table>}
  </section>;
}
