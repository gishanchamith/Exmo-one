"use client";

import { useActionState } from "react";
import { removeRole } from "./actions";

type RemovalOption = {
  membershipId: string;
  memberLabel: string;
  unitLabel: string;
  roles: { id: string; name: string }[];
};
type State = { kind: "idle" | "success" | "error"; message: string };

async function submitRemoval(_previous: State, formData: FormData): Promise<State> {
  try {
    await removeRole(formData);
    return { kind: "success", message: "Role removed." };
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : "Role could not be removed." };
  }
}

export function RoleRemovalList({ options }: { options: RemovalOption[] }) {
  const [state, formAction, pending] = useActionState<State, FormData>(submitRemoval, { kind: "idle", message: "" });
  if (!options.length) return null;

  return <details className="mt-4 border-t border-slate-100 pt-4">
    <summary className="cursor-pointer text-xs font-semibold">Manage assigned roles</summary>
    <div className="mt-3 space-y-2">
      {options.map((option) => option.roles.map((role) => <form key={`${option.membershipId}:${role.id}`} action={formAction} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
        <input type="hidden" name="membershipId" value={option.membershipId}/>
        <input type="hidden" name="roleId" value={role.id}/>
        <span className="min-w-0 flex-1 text-xs text-slate-700">{option.unitLabel} · {option.memberLabel} — {role.name}</span>
        <button type="submit" disabled={pending} className="rounded-md border border-rose-200 px-2 py-1 text-[10px] font-medium text-rose-800 disabled:opacity-50">{pending ? "Removing…" : "Remove role"}</button>
      </form>))}
      {state.message && <p role="status" aria-live="polite" className={`rounded-lg px-3 py-2 text-xs ${state.kind === "error" ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>{state.message}</p>}
    </div>
  </details>;
}
