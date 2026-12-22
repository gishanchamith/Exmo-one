"use client";

import { useActionState, useState } from "react";
import { assignRole } from "./actions";

type RoleOption = { id: string; name: string; description: string };
type AssignmentOption = {
  membershipId: string;
  memberLabel: string;
  unitLabel: string;
  unitType: string;
  roles: RoleOption[];
};
type FormState = { kind: "idle" | "success" | "error"; message: string };

async function submitRole(_previous: FormState, formData: FormData): Promise<FormState> {
  try {
    await assignRole(formData);
    return { kind: "success", message: "Role assigned to this unit membership." };
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : "Role was not assigned." };
  }
}

export function RoleAssignmentForm({ options }: { options: AssignmentOption[] }) {
  const [selectedMembershipId, setSelectedMembershipId] = useState(options[0]?.membershipId ?? "");
  const [selectedRoleId, setSelectedRoleId] = useState(options[0]?.roles[0]?.id ?? "");
  const [state, formAction, pending] = useActionState<FormState, FormData>(submitRole, { kind: "idle", message: "" });
  const selected = options.find((option) => option.membershipId === selectedMembershipId);
  const selectedRole = selected?.roles.find((role) => role.id === selectedRoleId) ?? selected?.roles[0];

  if (!options.length) return null;

  return <form action={formAction} className="mt-4 grid gap-2 border-t border-slate-100 pt-4">
    <p className="text-xs font-semibold">Assign a role</p>
    <label className="text-xs text-slate-600">Member and unit<select
      name="membershipId"
      value={selectedMembershipId}
      onChange={(event) => {
        const nextMembershipId = event.target.value;
        setSelectedMembershipId(nextMembershipId);
        setSelectedRoleId(options.find((option) => option.membershipId === nextMembershipId)?.roles[0]?.id ?? "");
      }}
      className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"
      required
    >{options.map((option) => <option key={option.membershipId} value={option.membershipId}>
      {option.unitLabel} · {option.memberLabel} ({option.unitType.replaceAll("_", " ")})
    </option>)}</select></label>
    <label className="text-xs text-slate-600">Available role<select
      name="roleId"
      value={selectedRole?.id ?? ""}
      onChange={(event) => setSelectedRoleId(event.target.value)}
      required
      className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"
    >{selected?.roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
    {selectedRole?.description && <p className="text-[10px] leading-4 text-slate-500">{selectedRole.description}</p>}
    {state.message && <p role="status" aria-live="polite" className={`rounded-lg px-3 py-2 text-xs ${state.kind === "error" ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>{state.message}</p>}
    <button disabled={pending} className="h-10 rounded-lg border border-teal-800 text-sm font-medium text-teal-900 disabled:opacity-50">
      {pending ? "Assigning…" : "Assign role"}
    </button>
  </form>;
}
