import Link from "next/link";
import { InlineWorkForm } from "@/components/inline-work-form";
import { committeeWork } from "@/lib/committee-work";
import { workspaceDate } from "@/lib/workspace-date";
import { WorkForm } from "@/components/work-form";
import { TaskFields } from "./task-fields";
import { completeTask, createTask, reviewTask, startTask, submitTaskForReview } from "./actions";

export const instant = false;

export default async function TasksPage({searchParams}: PageProps<"/tasks">) {
  const {unit: selected} = await searchParams;
  const {supabase,user,eventId,units,managed,error} = await committeeWork();
  const unit = units.find(item=>item.id===selected)?.id;
  let taskQuery = supabase.from("tasks").select("id,title,description,status,priority,due_on,owner_id,reviewer_id,organizational_unit_id,requires_review").eq("event_edition_id",eventId);
  if (unit) taskQuery=taskQuery.eq("organizational_unit_id",unit);
  const [result, directory] = await Promise.all([
    taskQuery.order("due_on",{ascending:true,nullsFirst:false}).limit(500),
    supabase.rpc("get_member_directory",{search_text:null}),
  ]);
  const tasks = result.data ?? [];
  const names = new Map(units.map(u=>[u.id,u.name]));
  const people: {user_id:string;full_name:string;organizational_unit_id:string;event_edition_id:string;is_active:boolean}[] = directory.data ?? [];
  const activePeople = people.filter(p=>p.event_edition_id===eventId && p.is_active);
  const personNames = new Map(people.map(p=>[p.user_id,p.full_name]));
  const assignable = managed("tasks.manage");
  const today = workspaceDate();
  const finished = (status:string) => ["completed","cancelled"].includes(status);
  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><Link href="/projects" className="text-sm text-teal-800">EXMO overview</Link><h1 className="mt-2 text-2xl font-semibold">Tasks</h1><p className="mt-1 text-sm text-slate-500">Assign work to a committee member and track it through completion.</p></div>
      {assignable.length>0 && !directory.error && <WorkForm title="Create task" action={createTask} submitLabel="Assign task"><TaskFields units={assignable} people={activePeople} initialUnit={assignable.some(u=>u.id===unit)?unit:undefined}/></WorkForm>}
    </header>
    {(error || result.error || directory.error) && <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Some committee work could not load. Refresh the page or contact your administrator.</p>}
    <div className="mt-5 grid gap-3 sm:grid-cols-3">{[["Open",tasks.filter(t=>!finished(t.status)).length],["Overdue",tasks.filter(t=>!finished(t.status)&&t.due_on&&t.due_on<today).length],["Completed",tasks.filter(t=>t.status==="completed").length]].map(([label,value])=><div key={label} className="rounded-xl border bg-white p-4"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></div>)}</div>
    <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">{unit?names.get(unit)??"Committee":"Task register"}</h2><form method="get" className="flex gap-2"><select name="unit" defaultValue={unit??""} aria-label="Filter by committee" className="rounded-lg border px-2 py-2 text-sm"><option value="">All visible committees</option>{units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select><button className="rounded-lg border px-3 text-sm">Filter</button></form></div>
    {tasks.length===0?<p className="py-12 text-center text-sm text-slate-500">No tasks in this view.</p>:<div className="mt-4 divide-y">{tasks.map(t=><article key={t.id} className="py-4">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs text-teal-800">{names.get(t.organizational_unit_id)??"Committee"} · {t.priority} priority</p><h3 className="mt-1 font-semibold">{t.title}</h3></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs capitalize">{t.status.replaceAll("_"," ")}</span></div>
      {t.description&&<p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{t.description}</p>}
      <p className="mt-2 text-xs text-slate-600">Assigned to {t.owner_id===user.id?"you":personNames.get(t.owner_id)??"Committee member"}{t.due_on?` · Due ${t.due_on}`:""}{t.requires_review?` · Reviewer: ${t.reviewer_id===user.id?"you":personNames.get(t.reviewer_id)??"Committee member"}`:""}</p>
      <div className="mt-3 flex flex-wrap gap-3 text-sm font-medium text-teal-800">
        {t.owner_id===user.id&&["assigned","changes_requested","on_hold","blocked","reopened"].includes(t.status)&&<InlineWorkForm action={startTask}><input type="hidden" name="taskId" value={t.id}/><button>Start work</button></InlineWorkForm>}
        {t.owner_id===user.id&&(t.status==="approved"||!t.requires_review&&["assigned","in_progress"].includes(t.status))&&<InlineWorkForm action={completeTask}><input type="hidden" name="taskId" value={t.id}/><button>Mark complete</button></InlineWorkForm>}
        {t.owner_id===user.id&&t.status==="in_progress"&&t.requires_review&&<InlineWorkForm action={submitTaskForReview}><input type="hidden" name="taskId" value={t.id}/><button>Submit for review</button></InlineWorkForm>}
        {t.reviewer_id===user.id&&t.status==="submitted_for_review"&&<InlineWorkForm action={reviewTask} className="flex gap-3"><input type="hidden" name="taskId" value={t.id}/><button name="decision" value="approved">Approve</button><button name="decision" value="changes_requested" className="text-orange-700">Request changes</button></InlineWorkForm>}
      </div>
    </article>)}</div>}</section>
  </div></main>;
}
