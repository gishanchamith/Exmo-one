"use client";

import { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { MeetingSummaryContent } from "./meeting-summary-content";

export function MeetingSummaryReader({ summary }: { summary: string }) {
  const [expanded, setExpanded] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (expanded && !dialog.open) dialog.showModal();
    if (!expanded && dialog.open) dialog.close();
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [expanded]);

  return <>
    <button type="button" aria-expanded={expanded} aria-controls="meeting-summary-reading-mode" onClick={() => setExpanded(true)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:border-teal-700 hover:text-teal-900">
      <Maximize2 size={14}/> Focus summary
    </button>
    <dialog ref={dialogRef} id="meeting-summary-reading-mode" aria-labelledby="meeting-summary-reading-title" onClose={() => setExpanded(false)} className="fixed inset-0 m-0 h-screen max-h-none w-screen max-w-none overflow-hidden border-0 bg-[#f5f7f8] p-0 text-slate-900 backdrop:bg-slate-950/45">
      <div className="flex h-full flex-col">
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 sm:px-10">
        <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-teal-800">Meeting summary</p><h2 id="meeting-summary-reading-title" className="mt-1 text-base font-semibold text-slate-950">Focused reading view</h2></div>
        <button type="button" onClick={() => dialogRef.current?.close()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0c3544] px-4 text-sm font-medium text-white hover:bg-[#155064]"><Minimize2 size={15}/> Exit focus</button>
      </header>
      <article className="min-h-0 flex-1 overflow-y-auto px-5 py-8 sm:px-10 sm:py-12">
        <div className="mx-auto max-w-6xl rounded-2xl border border-slate-200 bg-white px-7 py-9 shadow-sm sm:px-12 sm:py-12">
          {summary.trim() ? <MeetingSummaryContent summary={summary}/> : <p className="text-lg leading-8 text-slate-500">No summary has been added yet.</p>}
        </div>
      </article>
      </div>
    </dialog>
  </>;
}
