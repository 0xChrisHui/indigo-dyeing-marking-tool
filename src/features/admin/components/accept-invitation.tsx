"use client";

import { useState, type FormEvent } from "react";
import { button } from "./controls";

export function AcceptInvitationForm() {
  const [invalid, setInvalid] = useState(false);
  function prepare(event: FormEvent<HTMLFormElement>) {
    const input = event.currentTarget.querySelector<HTMLInputElement>("input[name=token]");
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
    if (!input || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      event.preventDefault();
      setInvalid(true);
      return;
    }
    input.value = token;
  }

  return <form method="post" action="/auth/semi/invite/accept" className="space-y-3" onSubmit={prepare}>
    <input type="hidden" name="token" />
    <button className={button}>Sign in with Semi</button>
    {invalid && <p role="alert">Open the complete invitation link and try again.</p>}
  </form>;
}
