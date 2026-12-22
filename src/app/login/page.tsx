import { signIn } from "./actions";

export const instant = false;

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const error = params.error;

  return (
    <main className="grid min-h-screen place-items-center bg-[#f4f7f9] px-5 py-12">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-[#0c3544] text-sm font-bold text-white">EX</div>
          <div><p className="font-semibold text-slate-900">EXMO One</p><p className="text-xs text-slate-500">Unified Event Management Platform</p></div>
        </div>
        <h1 className="text-2xl font-semibold text-slate-950">Welcome back</h1>
        <p className="mt-2 text-sm text-slate-600">Sign in with your authorized EXMO account.</p>
        {params.notice && <p role="status" className="mt-5 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{params.notice}</p>}
        {error && <p role="alert" className="mt-5 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
        <form action={signIn} className="mt-6 space-y-4">
          <label className="block text-sm font-medium text-slate-700">University email<input required name="email" type="email" autoComplete="email" className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100" /></label>
          <label className="block text-sm font-medium text-slate-700">Password<input required name="password" type="password" autoComplete="current-password" className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100" /></label>
          <button className="h-11 w-full rounded-lg bg-[#0c3544] font-medium text-white hover:bg-[#155064]">Sign in</button>
        </form>
        <p className="mt-6 text-xs leading-5 text-slate-500">Accounts are provisioned by an authorized administrator. Self-registration is disabled.</p>
      </section>
    </main>
  );
}
