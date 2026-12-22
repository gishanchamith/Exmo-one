"use client";
import { useState } from "react";
import { UnitField, fieldClass, labelClass } from "@/components/work-fields";
export function RiskFields({units}:{units:{id:string;name:string}[]}) {
  const [kind,setKind]=useState("risk");
  return <>
    <UnitField units={units}/>
    <label className={labelClass}>Type<select name="recordType" value={kind} onChange={e=>setKind(e.target.value)} className={fieldClass}><option value="risk">Risk — might happen</option><option value="issue">Issue — already happening</option></select></label>
    <label className={labelClass}>Title<input name="title" minLength={3} maxLength={180} required className={fieldClass}/></label>
    <label className={labelClass}>Description<textarea name="description" required minLength={5} maxLength={8000} rows={4} className={fieldClass}/></label>
    <label className={labelClass}>Category<select name="category" className={fieldClass}>{["operational","schedule","people","safety","technical","resource","external","other"].map(x=><option key={x}>{x}</option>)}</select></label>
    <div className="grid grid-cols-2 gap-3">{kind==="risk"&&<label className={labelClass}>Likelihood (1–5)<input name="probability" type="number" min="1" max="5" required defaultValue="3" className={fieldClass}/></label>}<label className={labelClass}>Impact (1–5)<input name="impact" type="number" min="1" max="5" required defaultValue="3" className={fieldClass}/></label></div>
    <label className={labelClass}>Response plan<textarea name="mitigation" rows={3} maxLength={5000} className={fieldClass}/></label>
    <label className={labelClass}>Backup plan<textarea name="contingency" rows={2} maxLength={5000} className={fieldClass}/></label>
    <label className={labelClass}>Follow-up date<input name="dueOn" type="date" className={fieldClass}/></label>
    <label className={labelClass}>Visibility<select name="visibility" className={fieldClass}><option value="unit">Responsible unit and authorized leadership</option><option value="executive">Restricted to reporter and authorized leadership</option></select></label>
  </>;
}
