import Link from "next/link";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { CalendarDays, CircleDashed, Flag, Target } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";
import { createMilestone, toggleMilestone } from "./actions";

export const instant = false;

export default async function MilestonesPage() {
  await io();
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberships } = await supabase.from("memberships")
    .select("organizational_unit_id,role_assignments(roles(permissions))")
    .eq("user_id", user.id).eq("is_active", true);
  const canManage = (memberships ?? []).some((membership) => asRows(membership.role_assignments)
    .some((assignment) => asRows(assignment.roles).some((role) => Array.isArray(role.permissions) && role.permissions.includes("projects.manage"))));
  const [milestoneResult, projectResult] = await Promise.all([
    supabase.from("milestones").select("id,name,description,due_on,weight,completed_at,project_id,event_edition_id").order("due_on", { ascending: true, nullsFirst: false }).limit(200),
    supabase.from("projects").select("id,name,owner_unit_id").neq("status", "archived").order("name").limit(200),
  ]);
  const milestones = milestoneResult.data ?? [];
  const projects = projectResult.data ?? [];
  const projectNames = new Map(projects.map((project) => [project.id, project.name]));
  const today = new Date().toISOString().slice(0, 10);
  const completed = milestones.filter((milestone) => milestone.completed_at).length;
  const overdue = milestones.filter((milestone) => !milestone.completed_at && milestone.due_on && milestone.due_on < today).length;

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-slate-500">Committee work / Delivery checkpoints</p><h1 className="mt-1 text-2xl font-semibold">Milestones</h1><p className="mt-1 text-sm text-slate-500">Track project outcomes and key dates across the units you can access.</p></div><Link href="/projects" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700">Open projects</Link></div>
    {(milestoneResult.error || projectResult.error) && <p role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Milestones could not be fully loaded. Check that Phase 1 and membership permission migrations are applied.</p>}
    <section className="mt-6 grid gap-3 sm:grid-cols-3"><article className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Visible milestones</p><p className="mt-1 text-2xl font-semibold">{milestones.length}</p></article><article className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Completed</p><p className="mt-1 text-2xl font-semibold">{completed}</p></article><article className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Past due</p><p className="mt-1 text-2xl font-semibold">{overdue}</p></article></section>
    <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_330px]"><section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Milestone register</h2>{milestones.length === 0 ? <div className="grid justify-items-center py-14 text-center"><Target size={30} className="text-slate-300"/><p className="mt-3 text-sm font-medium">No milestones yet</p><p className="mt-1 text-xs text-slate-500">Project leads can add delivery checkpoints.</p></div> : <div className="mt-3 divide-y divide-slate-100">{milestones.map((milestone) => <article key={milestone.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div className="flex min-w-0 items-start gap-3"><CircleDashed size={18} className={`mt-0.5 shrink-0 ${milestone.completed_at ? "text-teal-700" : "text-slate-400"}`}/><div><p className={`font-medium ${milestone.completed_at ? "text-slate-500 line-through" : "text-slate-900"}`}>{milestone.name}</p><p className="mt-1 text-xs text-slate-500">{projectNames.get(milestone.project_id) ?? "Project"} · Weight {milestone.weight}{milestone.due_on ? ` · Due ${milestone.due_on}` : " · No deadline"}</p>{milestone.description && <p className="mt-1 max-w-xl text-sm text-slate-600">{milestone.description}</p>}</div></div><div className="flex items-center gap-3">{milestone.due_on && !milestone.completed_at && milestone.due_on < today && <span className="text-xs font-medium text-rose-700">Overdue</span>}<form action={toggleMilestone}><input type="hidden" name="milestoneId" value={milestone.id}/><button disabled={!canManage} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40">{milestone.completed_at ? "Reopen" : "Complete"}</button></form></div></article>)}</div>}</section>
    <section className="h-fit rounded-xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2"><Flag size={17} className="text-teal-800"/><h2 className="font-semibold">Add milestone</h2></div>{!canManage ? <p className="mt-3 text-sm leading-5 text-slate-500">A project management role is required to add or complete milestones.</p> : projects.length === 0 ? <p className="mt-3 text-sm text-slate-500">Create or open a project before adding milestones.</p> : <form action={createMilestone} className="mt-4 space-y-3"><label className="block text-xs font-medium text-slate-700">Project<select name="projectId" required className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><label className="block text-xs font-medium text-slate-700">Milestone name<input name="name" required minLength={3} maxLength={180} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label><label className="block text-xs font-medium text-slate-700">Description<textarea name="description" maxLength={4000} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label><label className="block text-xs font-medium text-slate-700">Due date<input name="dueOn" type="date" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label><label className="block text-xs font-medium text-slate-700">Progress weight<input name="weight" type="number" min="0.01" max="999.99" step="0.01" defaultValue="1" required className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/><span className="mt-1 block font-normal text-slate-500">Used for weighted project progress.</span></label><button className="h-10 w-full rounded-lg bg-[#0c3544] text-sm font-medium text-white">Add milestone</button></form>}
      <div className="mt-5 flex items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500"><CalendarDays size={14}/> Milestone access follows project membership and manager roles.</div>
    </section></div>
  </div></main>;
}
