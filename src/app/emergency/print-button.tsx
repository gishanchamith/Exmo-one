"use client";

export function PrintButton() {
  return <button type="button" onClick={() => window.print()} className="print:hidden rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium">Print this plan</button>;
}
