"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function WorkspaceError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    if (error.digest) console.error("EXMO workspace screen error", error.digest);
  }, [error]);

  return <main className="grid min-h-[70vh] place-items-center bg-[#f5f7f8] px-5 py-12"><section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"><div className="grid size-11 place-items-center rounded-xl bg-amber-50 text-amber-800"><AlertTriangle size={21}/></div><h1 className="mt-4 text-xl font-semibold">This workspace screen could not load</h1><p className="mt-2 text-sm leading-6 text-slate-600">Your information has not been changed. Refresh the screen and check that your account has access. If it keeps failing, send the reference below to your EXMO administrator.</p>{process.env.NODE_ENV==="development"&&error.message&&<p role="status" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">Development detail: {error.message}</p>}{error.digest&&<p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-500">Reference: {error.digest}</p>}<div className="mt-5 flex flex-wrap gap-2"><button onClick={reset} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0c3544] px-4 text-sm font-medium text-white"><RefreshCw size={15}/> Try again</button><Link href="/" className="inline-flex h-10 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700">Back to dashboard</Link></div></section></main>;
}
