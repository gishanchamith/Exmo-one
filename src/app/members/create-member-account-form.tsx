"use client";

import { useActionState, useState } from "react";
import { createMemberAccount } from "./actions";

type RoleOption = { id: string; name: string };
type UnitOption = { id: string; name: string; roles: RoleOption[] };
type CreateAccountState = {
  kind: "idle" | "success" | "error";
  message: string;
  email?: string;
  temporaryPassword?: string;
};

async function submitAccount(_previous: CreateAccountState, formData: FormData): Promise<CreateAccountState> {
  try {
    return await createMemberAccount(formData);
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : "The account was not created." };
  }
}

export function CreateMemberAccountForm({ units }: { units: UnitOption[] }) {
  const [state, formAction, pending] = useActionState<CreateAccountState, FormData>(submitAccount, { kind: "idle", message: "" });
  const [copied, setCopied] = useState(false);

  async function copyPassword() {
    if (!state.temporaryPassword) return;
    await navigator.clipboard.writeText(state.temporaryPassword);
    setCopied(true);
  }

  return <form action={formAction} className="grid gap-2">
    <label className="text-xs text-slate-600">Full name<input name="fullName" required autoComplete="name" minLength={2} maxLength={160} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label>
    <label className="text-xs text-slate-600">EXMO email<input name="email" type="email" required autoComplete="email" maxLength={320} placeholder="member@example.com" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label>
    <label className="text-xs text-slate-600">Unit<select name="unitId" required className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm">{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label>
    <label className="text-xs text-slate-600">Role<select name="roleSelection" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"><option value="">No role yet — assign later</option>{units.map((unit) => unit.roles.length ? <optgroup key={unit.id} label={unit.name}>{unit.roles.map((role) => <option key={`${unit.id}:${role.id}`} value={`${unit.id}:${role.id}`}>{role.name}</option>)}</optgroup> : null)}</select></label>
    <label className="text-xs text-slate-600">Position title<input name="title" maxLength={120} placeholder="Optional position title" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label>
    <p className="text-[10px] leading-4 text-slate-500">Creates a confirmed login without sending email. The one-time password appears here after creation; share it privately. The member must replace it at first sign in.</p>
    {state.message && <div role={state.kind === "error" ? "alert" : "status"} aria-live="polite" className={`rounded-lg px-3 py-2 text-xs ${state.kind === "error" ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-900"}`}>
      <p>{state.message}</p>
      {state.temporaryPassword && <div className="mt-2 grid gap-2">
        <p><span className="font-semibold">{state.email}</span> · temporary password (shown once)</p>
        <code className="break-all rounded bg-white px-2 py-2 text-sm">{state.temporaryPassword}</code>
        <button type="button" onClick={copyPassword} className="justify-self-start rounded border border-emerald-700 px-3 py-1.5 font-medium">{copied ? "Copied" : "Copy temporary password"}</button>
      </div>}
    </div>}
    <button disabled={pending} className="h-10 rounded-lg bg-[#0c3544] text-sm font-medium text-white disabled:opacity-50">{pending ? "Creating account…" : "Create account and membership"}</button>
  </form>;
}
