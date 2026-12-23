"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";

export function WorkForm({ title, action, children, submitLabel = "Save" }: {
  title: string; action: (data: FormData) => Promise<void>; children: ReactNode; submitLabel?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setError("");
    try {
      await action(data);
      form.reset();
      dialog.current?.close();
      router.refresh();
    } catch {
      setError("Could not save. Check the selected committee, required fields and permissions, then retry.");
    } finally { setPending(false); }
  }
  return <>
    <button type="button" onClick={() => dialog.current?.showModal()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0c3544] px-4 text-sm font-medium text-white"><Plus size={16}/>{title}</button>
    <dialog ref={dialog} aria-label={title} onCancel={e => { if (pending) e.preventDefault(); }} className="m-auto max-h-[90dvh] w-[min(94vw,650px)] overflow-hidden rounded-xl bg-white p-0 shadow-xl backdrop:bg-slate-950/45">
      <form onSubmit={submit} className="flex max-h-[90dvh] min-h-0 flex-col overflow-hidden">
        <header className="flex shrink-0 items-center justify-between border-b px-6 py-4"><h2 className="text-lg font-semibold">{title}</h2><button type="button" disabled={pending} aria-label="Close" onClick={() => dialog.current?.close()}><X size={20}/></button></header>
        <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain px-6 py-5 [scrollbar-gutter:stable]">
          <fieldset disabled={pending} className="min-w-0 space-y-4">{children}</fieldset>
        </div>
        {error && <p role="alert" className="shrink-0 bg-amber-50 px-6 py-3 text-sm text-amber-900">{error}</p>}
        <footer className="flex shrink-0 justify-end gap-3 border-t px-6 py-4"><button type="button" disabled={pending} onClick={() => dialog.current?.close()} className="rounded-lg border px-4 py-2 text-sm">Cancel</button><button disabled={pending} className="rounded-lg bg-[#0c3544] px-4 py-2 text-sm text-white disabled:opacity-50">{pending ? "Saving…" : submitLabel}</button></footer>
      </form>
    </dialog>
  </>;
}
