import Link from "next/link";
import { InlineWorkForm } from "@/components/inline-work-form";
import { committeeWork } from "@/lib/committee-work";
import { workspaceDate } from "@/lib/workspace-date";
import { WorkForm } from "@/components/work-form";
import { UnitField, fieldClass, labelClass } from "@/components/work-fields";
import { createMilestone, toggleMilestone } from "./actions";

export const instant = false;

export default async function MilestonesPage({searchParams}: PageProps<"/milestones">) {
  const {unit:selected}=await searchParams;
  const {supabase,eventId,units,can,managed,error}=await committeeWork();
  const unit=units.find(item=>item.id===selected)?.id;
  let query=supabase.from("milestones").select("id,name,description,due_on,completed_at,organizational_unit_id").eq("event_edition_id",eventId);
  if (unit) query=query.eq("organizational_unit_id",unit);
  const result=await query.order("due_on",{ascending:true,nullsFirst:false}).limit(500);
  const milestones=result.data??[];
  const names=new Map(units.map(u=>[u.id,u.name]));
  const managers=managed("tasks.manage");
  const today=workspaceDate();
  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><Link href="/projects" className="text-sm text-teal-800">EXMO overview</Link><h1 className="mt-2 text-2xl font-semibold">Milestones</h1><p className="mt-1 text-sm text-slate-500">Major committee deliverables and deadlines for EXMO.</p></div>{managers.length>0&&<WorkForm title="Add milestone" action={createMilestone}><UnitField units={managers}/><label className={labelClass}>Milestone<input name="name" required minLength={3} maxLength={180} className={fieldClass} placeholder="e.g. Confirm all school registrations"/></label><label className={labelClass}>Success criteria<textarea name="description" rows={4} className={fieldClass} maxLength={4000}/></label><label className={labelClass}>Target date<input name="dueOn" type="date" required className={fieldClass}/></label></WorkForm>}</header>
    {(error||result.error)&&<p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Milestones could not be fully loaded.</p>}
    <div className="mt-5 grid gap-3 sm:grid-cols-3">{[["Upcoming",milestones.filter(m=>!m.completed_at&&(!m.due_on||m.due_on>=today)).length],["Overdue",milestones.filter(m=>!m.completed_at&&m.due_on&&m.due_on<today).length],["Completed",milestones.filter(m=>m.completed_at).length]].map(([label,value])=><div key={label} className="rounded-xl border bg-white p-4"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></div>)}</div>
    <section className="mt-5 rounded-xl border bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Delivery timeline</h2><form method="get" className="flex gap-2"><select name="unit" defaultValue={unit??""} aria-label="Filter by committee" className="rounded-lg border px-2 py-2 text-sm"><option value="">All visible committees</option>{units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select><button className="rounded-lg border px-3 text-sm">Filter</button></form></div>
    {milestones.length===0?<p className="py-12 text-center text-sm text-slate-500">No milestones recorded yet.</p>:<div className="mt-4 divide-y">{milestones.map(m=><article key={m.id} className="flex flex-wrap items-start justify-between gap-3 py-4"><div><p className="text-xs text-teal-800">{names.get(m.organizational_unit_id)??"Committee"}</p><h3 className="mt-1 font-semibold">{m.name}</h3>{m.description&&<p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{m.description}</p>}<p className="mt-2 text-xs text-slate-500">{m.completed_at?"Completed":m.due_on&&m.due_on<today?"Overdue":"Open"} · {m.due_on??"No target date"}</p></div>{can(m.organizational_unit_id,"tasks.manage")&&<InlineWorkForm action={toggleMilestone}><input type="hidden" name="milestoneId" value={m.id}/><button className="rounded-lg border px-3 py-2 text-xs font-medium">{m.completed_at?"Reopen":"Mark complete"}</button></InlineWorkForm>}</article>)}</div>}</section>
  </div></main>;
}
