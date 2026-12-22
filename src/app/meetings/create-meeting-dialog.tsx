"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarPlus, X } from "lucide-react";
import { createMeeting } from "./actions";
import { BrowserTimezoneFields } from "./browser-timezone-fields";

type UnitOption = { id: string; name: string; unit_type: string };

export function CreateMeetingDialog({ units, calendarLinksReady }: { units: UnitOption[]; calendarLinksReady: boolean }) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return <>
    <button type="button" onClick={() => setOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0c3544] px-4 text-sm font-medium text-white shadow-sm hover:bg-[#155064]">
      <CalendarPlus size={16}/> Create meeting
    </button>
    <dialog ref={dialogRef} aria-labelledby="create-meeting-heading" onClose={() => setOpen(false)} className="m-auto max-h-[min(90vh,900px)] w-[min(94vw,680px)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-950/45">
      <div className="flex max-h-[min(90vh,900px)] flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5 sm:px-8">
          <div><p className="text-xs font-semibold uppercase tracking-widest text-teal-800">Meetings &amp; reports</p><h2 id="create-meeting-heading" className="mt-1 text-xl font-semibold text-slate-950">Create meeting report</h2><p className="mt-1 text-sm text-slate-500">Add the meeting basics and a useful summary. Location and Calendar link are optional.</p></div>
          <button type="button" aria-label="Close create meeting dialog" onClick={() => setOpen(false)} className="grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"><X size={17}/></button>
        </header>
        <div className="overflow-y-auto px-6 py-5 sm:px-8">
          <form action={createMeeting} className="space-y-4">
            <BrowserTimezoneFields/>
            <label className="block text-sm font-medium text-slate-700">Committee or subcommittee<select name="unitId" required className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · {unit.unit_type.replaceAll("_", " ")}</option>)}</select></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium text-slate-700">Meeting title<input name="title" required minLength={3} maxLength={160} placeholder="Weekly committee meeting" className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label>
              <label className="block text-sm font-medium text-slate-700">Type<select name="meetingType" className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="regular">Regular</option><option value="special">Special</option><option value="planning">Planning</option><option value="review">Review</option><option value="other">Other</option></select></label>
            </div>
            <label className="block text-sm font-medium text-slate-700">Date and time<input type="datetime-local" name="meetingAt" required className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label>
            <label className="block text-sm font-medium text-slate-700">Meeting summary <span className="font-normal text-teal-800">Main report content</span><textarea name="summary" maxLength={12000} rows={8} placeholder={'Summarize the key discussion and outcomes.\n\nUse ## headings and - bullets to organize longer summaries.'} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm leading-6 focus:border-teal-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-100"/><span className="mt-1.5 block text-xs font-normal leading-5 text-slate-500">Separate ideas into short paragraphs. Use ## headings and - bullets for clear sections.</span></label>
            <label className="block text-sm font-medium text-slate-700">Location or call link <span className="font-normal text-slate-400">Optional</span><input name="location" maxLength={240} placeholder="Room or meeting link" className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label>
            {calendarLinksReady && <label className="block text-sm font-medium text-slate-700">Google Calendar event URL <span className="font-normal text-slate-400">Optional</span><input name="calendarEventUrl" type="url" maxLength={2000} placeholder="Paste an EXMO Calendar event link" className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"/><span className="mt-1 block text-xs font-normal text-slate-500">Leave blank if this meeting has no EXMO Calendar event.</span></label>}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={() => setOpen(false)} className="h-10 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700">Cancel</button><button className="h-10 rounded-lg bg-[#0c3544] px-5 text-sm font-medium text-white hover:bg-[#155064]">Create report</button></div>
          </form>
        </div>
      </div>
    </dialog>
  </>;
}
