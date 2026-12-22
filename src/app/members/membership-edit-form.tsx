"use client";

import { useActionState } from "react";
import { updateMembership } from "./actions";

type State = { kind: "idle" | "success" | "error"; message: string };

async function saveMembership(_previous: State, formData: FormData): Promise<State> {
  try {
    await updateMembership(formData);
    return { kind: "success", message: "Membership updated." };
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : "Membership was not updated." };
  }
}

export function MembershipEditForm({
  membershipId,
  title,
  isActive,
  endsAt,
}: {
  membershipId: string;
  title: string | null;
  isActive: boolean;
  endsAt: string | null;
}) {
  const [state, formAction, pending] = useActionState<State, FormData>(saveMembership, { kind: "idle", message: "" });

  return <details className="min-w-40">
    <summary className="cursor-pointer text-xs font-semibold text-teal-800">Edit membership</summary>
    <form action={formAction} className="mt-2 grid min-w-56 gap-2 rounded-lg bg-slate-50 p-3">
      <input type="hidden" name="membershipId" value={membershipId}/>
      <label className="text-[10px] font-medium text-slate-600">Position title<input name="title" maxLength={120} defaultValue={title ?? ""} placeholder="Optional title" className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"/></label>
      <label className="text-[10px] font-medium text-slate-600">Membership status<select name="isActive" defaultValue={String(isActive)} className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"><option value="true">Active</option><option value="false">Inactive</option></select></label>
      <label className="text-[10px] font-medium text-slate-600">End date<input type="date" name="endsOn" defaultValue={endsAt?.slice(0, 10) ?? ""} className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"/><span className="mt-1 block font-normal">Leave blank for no end date.</span></label>
      {state.message && <p role="status" aria-live="polite" className={`rounded-lg px-2 py-1.5 text-[10px] ${state.kind === "error" ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>{state.message}</p>}
      <button disabled={pending} className="h-9 rounded-lg border border-teal-800 bg-white text-xs font-medium text-teal-900 disabled:opacity-50">{pending ? "Saving..." : "Save membership"}</button>
    </form>
  </details>;
}
