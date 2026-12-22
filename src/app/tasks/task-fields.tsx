"use client";

import { useState } from "react";
import { fieldClass, labelClass } from "@/components/work-fields";

type Person = { user_id: string; full_name: string; organizational_unit_id: string };
export function TaskFields({ units, people, initialUnit }: { units: { id: string; name: string }[]; people: Person[]; initialUnit?: string }) {
  const [unit, setUnit] = useState(initialUnit ?? units[0]?.id ?? "");
  const [owner, setOwner] = useState("");
  const [review, setReview] = useState(false);
  const members = people.filter(p => p.organizational_unit_id === unit);
  return <>
    <label className={labelClass}>Responsible committee<select name="unitId" value={unit} onChange={e => { setUnit(e.target.value); setOwner(""); }} className={fieldClass} required>{units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
    <label className={labelClass}>Assigned to<select name="ownerId" value={owner} onChange={e => setOwner(e.target.value)} required className={fieldClass}><option value="">Select a member</option>{members.map(p => <option key={p.user_id} value={p.user_id}>{p.full_name}</option>)}</select></label>
    {!members.length && <p className="text-sm text-amber-800">Add an active member to this committee before assigning work.</p>}
    <label className={labelClass}>Task title<input name="title" required minLength={3} maxLength={160} className={fieldClass} placeholder="e.g. Publish the school outreach invitation"/></label>
    <label className={labelClass}>Description<textarea name="description" rows={4} maxLength={4000} className={fieldClass} placeholder="Describe the expected outcome."/></label>
    <div className="grid grid-cols-2 gap-3"><label className={labelClass}>Priority<select name="priority" className={fieldClass}><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="critical">Critical</option></select></label><label className={labelClass}>Due date<input type="date" name="dueOn" className={fieldClass}/></label></div>
    <label className="flex items-center gap-2 text-sm"><input name="requiresReview" type="checkbox" checked={review} onChange={e => setReview(e.target.checked)}/> Requires review</label>
    {review && <label className={labelClass}>Reviewer<select key={unit+owner} name="reviewerId" required className={fieldClass}><option value="">Select a different member</option>{members.filter(p => p.user_id !== owner).map(p => <option key={p.user_id} value={p.user_id}>{p.full_name}</option>)}</select></label>}
  </>;
}
