import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { changeTemporaryPassword } from "./actions";

export const instant = false;

export default async function ChangePasswordPage({ searchParams }: PageProps<"/change-password">) {
  const params = await searchParams;
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: claimsResult } = await supabase.auth.getClaims();
  const claims = claimsResult?.claims;
  const appMetadata = claims?.app_metadata;
  if (!appMetadata || typeof appMetadata !== "object" || (appMetadata as Record<string, unknown>).must_change_password !== true) redirect("/");

  return <main className="grid min-h-screen place-items-center bg-[#f4f7f9] px-5 py-12">
    <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-widest text-teal-800">EXMO One · account setup</p>
      <h1 className="mt-3 text-2xl font-semibold text-slate-950">Choose your password</h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">Your account was created by an authorized EXMO leader. Set a private password to finish setup.</p>
      {params.error && <p role="alert" className="mt-5 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{params.error}</p>}
      <form action={changeTemporaryPassword} className="mt-6 space-y-4">
        <label className="block text-sm font-medium text-slate-700">New password<input required name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3"/></label>
        <label className="block text-sm font-medium text-slate-700">Confirm new password<input required name="confirmPassword" type="password" minLength={12} maxLength={128} autoComplete="new-password" className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3"/></label>
        <button className="h-11 w-full rounded-lg bg-[#0c3544] font-medium text-white">Save password</button>
      </form>
      <p className="mt-4 text-xs leading-5 text-slate-500">Use at least 12 characters. Once saved, you will sign in again with your new password.</p>
    </section>
  </main>;
}
