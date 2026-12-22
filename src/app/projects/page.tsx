import Link from "next/link";
import { committeeWork } from "@/lib/committee-work";

export const instant = false;

export default async function ProjectsPage() {
  const {supabase,edition,eventId,error}=await committeeWork();
  const [progress,tasks,doneTasks,milestones,doneMilestones,requests,risks]=await Promise.all([
    supabase.rpc("get_committee_progress_summary"),
    supabase.from("tasks").select("id",{count:"exact",head:true}).eq("event_edition_id",eventId).neq("status","cancelled"),
    supabase.from("tasks").select("id",{count:"exact",head:true}).eq("event_edition_id",eventId).eq("status","completed"),
    supabase.from("milestones").select("id",{count:"exact",head:true}).eq("event_edition_id",eventId),
    supabase.from("milestones").select("id",{count:"exact",head:true}).eq("event_edition_id",eventId).not("completed_at","is",null),
    supabase.from("coordination_requests").select("id",{count:"exact",head:true}).eq("event_edition_id",eventId).not("status","in","(completed,rejected,cancelled)"),
    supabase.from("risks_and_issues").select("id",{count:"exact",head:true}).eq("event_edition_id",eventId).not("status","in","(resolved,closed)"),
  ]);
  const cards=[
    {label:"Tasks completed",value:doneTasks.count??0,total:tasks.count??0,href:"/tasks",failed:tasks.error||doneTasks.error},
    {label:"Milestones completed",value:doneMilestones.count??0,total:milestones.count??0,href:"/milestones",failed:milestones.error||doneMilestones.error},
    {label:"Open requests",value:requests.count??0,href:"/requests",failed:requests.error},
    {label:"Open risks & issues",value:risks.count??0,href:"/risks",failed:risks.error},
  ];
  const committees=(progress.data??[]).filter((c:{event_edition_id:string})=>c.event_edition_id===eventId) as {committee_unit_id:string;committee_name:string;task_count:number;completed_task_count:number;overdue_task_count:number;open_request_count:number}[];
  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl">
    <Link href="/" className="text-sm text-teal-800">Dashboard</Link>
    <header className="mt-4 rounded-xl bg-[#0c3544] p-7 text-white"><p className="text-sm text-teal-100">Event overview</p><h1 className="mt-2 text-3xl font-semibold">{edition ? `${edition.name} ${edition.year}` : "EXMO"}</h1><p className="mt-2 text-sm text-teal-100">One event. Work allocated across committees and subcommittees.</p>{edition&&<p className="mt-4 text-sm capitalize">{edition.phase.replaceAll("_"," ")}</p>}</header>
    {(error||cards.some(c=>c.failed)||progress.error)&&<p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Some progress information could not load.</p>}
    <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(c=><Link key={c.href} href={c.href} className="rounded-xl border bg-white p-5 hover:border-teal-500"><p className="text-sm text-slate-500">{c.label}</p><p className="mt-2 text-2xl font-semibold">{c.failed?"—":c.value}{!c.failed&&c.total!==undefined&&<span className="text-sm font-normal text-slate-500"> / {c.total}</span>}</p></Link>)}</div>
    <section className="mt-5 rounded-xl border bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Committee progress</h2><p className="mt-1 text-xs text-slate-500">Progress from each committee and its subcommittees. Counts use your permitted scope.</p></div><Link href="/departments" className="text-sm font-medium text-teal-800">Committee comparison →</Link></div>
    {committees.length===0?<p className="mt-4 text-sm text-slate-500">Committee progress will appear as work is added.</p>:<div className="mt-4 divide-y">{committees.map(c=>{const percent=c.task_count?Math.round(c.completed_task_count/c.task_count*100):0;return <article key={c.committee_unit_id} className="py-4"><div className="flex items-center justify-between"><h3 className="font-medium">{c.committee_name}</h3><span className="text-sm font-semibold">{percent}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-2 rounded-full bg-teal-700" style={{width:`${percent}%`}}/></div><p className="mt-2 text-xs text-slate-500">{c.completed_task_count}/{c.task_count} tasks complete · {c.overdue_task_count} overdue · {c.open_request_count} open requests</p></article>})}</div>}</section>
    <Link href="/reports" className="mt-5 inline-block text-sm font-medium text-teal-800">Read weekly reports →</Link>
  </div></main>;
}
