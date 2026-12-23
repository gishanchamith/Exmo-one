"use client";

import { useState, type FormEvent, type ReactNode } from "react";

export function InlineWorkForm({ action, children, className }: {
  action: (data: FormData) => Promise<void>;
  children: ReactNode;
  className?: string;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(event.currentTarget, button);
    setPending(true);
    setMessage("");
    try {
      await action(data);
      setMessage("Saved.");
    } catch {
      setMessage("Could not save. Refresh to check the latest status, then try again.");
    } finally {
      setPending(false);
    }
  }

  return <form onSubmit={submit} aria-busy={pending}>
    <fieldset disabled={pending} className={className}>{children}</fieldset>
    <p role="status" className="mt-1 text-xs text-slate-600">{pending ? "Saving…" : message}</p>
  </form>;
}
