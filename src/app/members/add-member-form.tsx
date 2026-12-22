"use client";

import { useActionState } from "react";
import { addMember } from "./actions";

type UnitOption = { id: string; name: string };
type AddMemberState = { kind: "idle" | "success" | "error"; message: string };

async function submitMember(_previous: AddMemberState, formData: FormData): Promise<AddMemberState> {
  try {
    await addMember(formData);
    return { kind: "success", message: "Member added to the unit." };
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : "Membership was not added." };
  }
}

export function AddMemberForm({ units }: { units: UnitOption[] }) {
  const [state, formAction, pending] = useActionState<AddMemberState, FormData>(submitMember, { kind: "idle", message: "" });

  return <form action={formAction} className="grid gap-2">
    <p className="text-xs font-semibold">Add existing EXMO login</p>
    <label className="text-xs text-slate-600">Unit<select name="unitId" required className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm">{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label>
    <label className="text-xs text-slate-600">EXMO account email<input name="email" type="email" required autoComplete="email" maxLength={320} placeholder="member@example.com" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label>
    <input name="title" maxLength={120} placeholder="Optional position title" className="h-10 rounded-lg border border-slate-300 px-3 text-sm"/>
    <p className="text-[10px] leading-4 text-slate-500">The person must already have a confirmed EXMO login. Use the new-account form above for someone who does not have a login yet.</p>
    {state.message && <p role="status" aria-live="polite" className={`rounded-lg px-3 py-2 text-xs ${state.kind === "error" ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>{state.message}</p>}
    <button disabled={pending} className="h-10 rounded-lg border border-teal-800 text-sm font-medium text-teal-900 disabled:opacity-50">{pending ? "Adding member…" : "Add member"}</button>
  </form>;
}
