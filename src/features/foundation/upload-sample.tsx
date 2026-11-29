"use client";

import { upload } from "@vercel/blob/client";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";

export function UploadSample({ initialId }: { initialId: string | null }) {
  const [status, setStatus] = useState("");
  const [id, setId] = useState<string | null>(initialId);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get("image");
    if (!(file instanceof File) || file.size === 0) return;
    setStatus("Uploading…");
    const options = { method: "POST", headers: { "content-type": "application/json" } };
    try {
      const keyName = "stage0-image:" + [file.name, file.size, file.lastModified].join(":");
      const previous = sessionStorage.getItem(keyName);
      const key = previous ?? crypto.randomUUID();
      sessionStorage.setItem(keyName, key);
      const response = await fetch("/api/foundation/uploads/intent", {
        ...options, body: JSON.stringify({ key, bytes: file.size, contentType: file.type }),
      });
      if (!response.ok) throw new Error("Intent refused.");
      const intent: { id: string; state: string; pathname: string; mode: string } = await response.json();
      const finish = () => fetch("/api/foundation/uploads/complete", { ...options, body: JSON.stringify(intent.id) });
      if (intent.state !== "ready") {
        const existing = intent.mode === "blob" && previous ? await finish() : null;
        if (!existing?.ok) {
          if (intent.mode === "blob") {
            await upload(intent.pathname, file, {
              access: "private", handleUploadUrl: "/api/foundation/uploads/token",
              clientPayload: intent.id, multipart: true,
            });
          }
          if (!(await finish()).ok) throw new Error("Completion refused.");
        }
      }
      window.history.replaceState(null, "", "?upload=" + intent.id);
      setId(intent.id);
      setStatus("Upload registered.");
    } catch {
      setStatus("Unable to complete upload.");
    }
  }
  return (
    <>
      <form onSubmit={submit}>
        <label>Example image <input name="image" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
        <Button type="submit">Upload example</Button>
      </form>
      <p role="status">{status}</p>
      {id && <a href={"/api/foundation/uploads/" + id}>Open registered upload</a>}
    </>
  );
}
