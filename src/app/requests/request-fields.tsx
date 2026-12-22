"use client";
import { useState } from "react";
import { fieldClass, labelClass } from "@/components/work-fields";

export function RequestFields({units, senders}: {units:{id:string;name:string}[];senders:{id:string;name:string}[]}) {
  const [sender,setSender]=useState(senders[0]?.id??"");
  return <>
    <label className={labelClass}>From committee<select name="requestingUnitId" className={fieldClass} value={sender} onChange={e=>setSender(e.target.value)} required>{senders.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
    <label className={labelClass}>To committee<select key={sender} name="receivingUnitId" className={fieldClass} required><option value="">Choose the responsible committee</option>{units.filter(u=>u.id!==sender).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
    <label className={labelClass}>Request title<input name="title" required minLength={3} maxLength={180} className={fieldClass} placeholder="e.g. Design the sponsorship brochure"/></label>
    <label className={labelClass}>What is needed?<textarea name="details" required minLength={5} maxLength={8000} rows={4} className={fieldClass}/></label>
    <label className={labelClass}>Expected deliverable<textarea name="deliverable" maxLength={3000} rows={2} className={fieldClass}/></label>
    <div className="grid grid-cols-2 gap-3"><label className={labelClass}>Needed by<input name="dueOn" type="date" className={fieldClass}/></label><label className={labelClass}>Priority<select name="priority" className={fieldClass}><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="urgent">Urgent</option></select></label></div>
  </>;
}
