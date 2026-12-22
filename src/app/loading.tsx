export default function Loading() {
  return <main aria-label="Loading workspace" className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8">
    <div className="mx-auto max-w-6xl animate-pulse">
      <div className="h-3 w-36 rounded bg-slate-200"/>
      <div className="mt-3 h-7 w-64 rounded bg-slate-200"/>
      <div className="mt-2 h-4 w-96 max-w-full rounded bg-slate-100"/>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((item) => <div key={item} className="h-32 rounded-xl border border-slate-200 bg-white"/>)}
      </div>
      <div className="mt-5 h-72 rounded-xl border border-slate-200 bg-white"/>
    </div>
  </main>;
}
