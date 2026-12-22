import Link from "next/link";
import { redirect } from "next/navigation";
import { FolderKanban } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";
import { createProject } from "./actions";

export const instant = false;

export default async function ProjectsPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberships } = await supabase.from("memberships").select("organizational_unit_id,user_id,role_assignments(roles(permissions))").eq("user_id", user.id).eq("is_active", true);
  const memberUnitIds = (memberships ?? []).map((membership) => membership.organizational_unit_id);
  const userPermissions=(memberships??[]).flatMap(membership=>asRows(membership.role_assignments).flatMap(assignment=>asRows(assignment.roles))).flatMap(role=>Array.isArray(role.permissions)?role.permissions:[]);
  const canManageProjects=userPermissions.includes("projects.manage");
  const safeUnitIds = memberUnitIds.length ? memberUnitIds : ["00000000-0000-0000-0000-000000000000"];
  const [projectResult, unitResult] = await Promise.all([
    supabase.from("projects").select("id,name,description,status,priority,starts_on,due_on,owner_unit_id,created_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("organizational_units").select("id,name").in("id", safeUnitIds).order("name"),
  ]);
  const projects = projectResult.data ?? [];
  const units = unitResult.data ?? [];
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]));

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl"><Link href="/" className="text-sm text-teal-800">← Dashboard</Link><div className="mt-4"><p className="text-sm text-slate-500">Management / Planning</p><h1 className="mt-1 text-2xl font-semibold">Projects</h1><p className="mt-1 text-sm text-slate-500">Projects belong to an event and an organizational unit.</p></div>
    <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]"><section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Project register</h2>{projects.length===0?<div className="grid justify-items-center py-16 text-center"><FolderKanban size={30} className="text-slate-300"/><p className="mt-3 text-sm font-medium">No projects yet</p><p className="mt-1 text-xs text-slate-500">Create one for a unit you belong to.</p></div>:<div className="mt-4 divide-y divide-slate-100">{projects.map(project=><article key={project.id} className="py-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-medium"><Link className="hover:text-teal-800" href={`/projects/${project.id}`}>{project.name}</Link></h3><p className="mt-1 text-xs text-slate-500">{unitNames.get(project.owner_unit_id)??"Organizational unit"} · {project.priority} priority</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs capitalize text-slate-600">{project.status.replaceAll("_"," ")}</span></div>{project.description&&<p className="mt-2 text-sm text-slate-600">{project.description}</p>}<p className="mt-2 text-xs text-slate-500">{project.starts_on?`Starts ${project.starts_on}`:"No start date"}{project.due_on?` · Due ${project.due_on}`:" · No deadline"}</p></article>)}</div>}</section>
    <section className="h-fit rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Create project</h2><p className="mt-1 text-xs leading-5 text-slate-500">Project creation is limited by database membership policies.</p>{units.length===0?<p className="mt-5 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">You need an active event membership before creating a project.</p>:!canManageProjects?<p className="mt-5 text-sm text-slate-500">A project management role is required.</p>:<form action={createProject} className="mt-4 space-y-3"><label className="block text-xs font-medium">Project name<input name="name" required minLength={3} maxLength={160} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label><label className="block text-xs font-medium">Owner unit<select name="unitId" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">{units.map(unit=><option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label><label className="block text-xs font-medium">Description<textarea name="description" rows={3} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label><label className="block text-xs font-medium">Priority<select name="priority" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"><option>normal</option><option>low</option><option>high</option><option>critical</option></select></label><div className="grid grid-cols-2 gap-3"><label className="block text-xs font-medium">Starts<input type="date" name="startsOn" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"/></label><label className="block text-xs font-medium">Deadline<input type="date" name="dueOn" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"/></label></div><button className="h-10 w-full rounded-lg bg-[#0c3544] text-sm font-medium text-white">Create project</button></form>}</section></div>
  </div></main>;
}
