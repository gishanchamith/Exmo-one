"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FilePlus2, X } from "lucide-react";
import { createWeeklyReport } from "@/app/coordination/actions";

type ReportingUnit = { id: string; name: string };

const inputClass = "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal";
const labelClass = "block text-sm font-medium text-slate-700";
const detailFields = [
  { name: "completed", label: "Completed this week" },
  { name: "blockers", label: "Blockers" },
  { name: "decisions", label: "Decisions needed" },
  { name: "priorities", label: "Priorities next week" },
];

export function CreateWeeklyReportDialog({ units }: { units: ReportingUnit[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<{ message: string; existingId?: string } | null>(null);

  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaving(true);
    setFailure(null);
    try {
      const result = await createWeeklyReport(data);
      if (result.ok) {
        form.reset();
        dialog.current?.close();
        router.push(`/reports/${result.id}`);
        return;
      }
      setFailure(result);
    } catch {
      setFailure({ message: "Could not confirm the save. Check your connection and retry." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}
        className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0c3544] px-4 text-sm font-medium text-white shadow-sm hover:bg-[#155064]">
        <FilePlus2 size={16} aria-hidden="true" /> Create weekly report
      </button>
      <dialog ref={dialog} aria-labelledby="create-weekly-report-title" onCancel={(event) => { if (saving) event.preventDefault(); }}
        className="m-auto max-h-[90dvh] w-[min(94vw,680px)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-950/45">
        <div className="flex max-h-[90dvh] flex-col">
          <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-100 px-6 py-4 sm:px-8">
            <h2 id="create-weekly-report-title" className="text-xl font-semibold">Create weekly report</h2>
            <button type="button" disabled={saving} aria-label="Close create weekly report dialog" onClick={() => dialog.current?.close()}
              className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
              <X size={17} aria-hidden="true" />
            </button>
          </header>
          <form onSubmit={saveDraft} className="flex min-h-0 flex-col overflow-hidden" aria-busy={saving}>
            <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain px-6 py-5 [scrollbar-gutter:stable] sm:px-8">
              <fieldset disabled={saving} className="min-w-0 space-y-4">
                <label className={labelClass}>Reporting unit
                  <select name="unitId" required className={inputClass}>
                    {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                  </select>
                </label>
                <p className="text-xs leading-5 text-slate-600">Your committee branch, all committee heads and assistant heads, and executive leadership can read this report.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>Period start
                    <input name="periodStart" type="date" required className={inputClass} />
                  </label>
                  <label className={labelClass}>Period end
                    <input name="periodEnd" type="date" required className={inputClass} />
                  </label>
                </div>
                <label className={labelClass}>Executive summary
                  <textarea name="summary" maxLength={10000} rows={8} aria-describedby="weekly-summary-format"
                    placeholder="What changed this week, and what needs attention?"
                    className="mt-1.5 block min-h-56 w-full resize-y rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-base font-normal leading-7 focus:bg-white" />
                </label>
                <p id="weekly-summary-format" className="text-xs text-slate-500">Use ## for headings, - for bullets, and **bold** for emphasis.</p>
                {detailFields.map(({ name, label }) => (
                  <label key={name} className={labelClass}>{label}
                    <textarea name={name} maxLength={6000} rows={3} className={inputClass} />
                  </label>
                ))}
              </fieldset>
            </div>
            {failure && <div role="alert" className="shrink-0 border-t border-amber-200 bg-amber-50 px-6 py-3 text-sm text-amber-950 sm:px-8">
              {failure.message} {failure.existingId && <Link className="font-medium underline" href={`/reports/${failure.existingId}`}>Open existing report</Link>}
            </div>}
            <footer className="flex shrink-0 justify-end gap-2 border-t border-slate-100 px-6 py-4 sm:px-8">
              <button type="button" disabled={saving} onClick={() => dialog.current?.close()}
                className="h-10 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700">Cancel</button>
              <button type="submit" disabled={saving} className="h-10 rounded-lg bg-[#0c3544] px-5 text-sm font-medium text-white hover:bg-[#155064] disabled:opacity-60">{saving ? "Saving…" : "Save report draft"}</button>
            </footer>
          </form>
        </div>
      </dialog>
    </>
  );
}
