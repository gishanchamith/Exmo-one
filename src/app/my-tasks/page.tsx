import Link from "next/link";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { CheckCircle2, CircleDashed, ClipboardList, Clock3 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { completeTask, reviewTask, startTask, submitTaskForReview } from "@/app/tasks/actions";

export const instant = false;

export default async function MyTasksPage() {
  await io();
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data, error } = await supabase.from("tasks")
    .select("id,title,description,status,priority,due_on,owner_id,reviewer_id,requires_review,organizational_unit_id")
    .or(`owner_id.eq.${user.id},reviewer_id.eq.${user.id}`)
    .order("due_on", { ascending: true, nullsFirst: false })
    .limit(200);
  const tasks = data ?? [];
  const unitIds = [...new Set(tasks.map((task) => task.organizational_unit_id))];
  const { data: units } = unitIds.length
    ? await supabase.from("organizational_units").select("id,name").in("id", unitIds)
    : { data: [] };
  const unitNames = new Map((units ?? []).map((unit) => [unit.id, unit.name]));
  const owned = tasks.filter((task) => task.owner_id === user.id);
  const reviewQueue = tasks.filter((task) => task.reviewer_id === user.id && task.status === "submitted_for_review");
  const openCount = owned.filter((task) => !["completed", "cancelled"].includes(task.status)).length;
  const overdueCount = owned.filter((task) => task.due_on && task.due_on < new Date().toISOString().slice(0, 10) && !["completed", "cancelled"].includes(task.status)).length;

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-slate-500">Workspace / Personal work</p><h1 className="mt-1 text-2xl font-semibold">My Tasks</h1><p className="mt-1 text-sm text-slate-500">Your assignments and the work waiting for your review.</p></div><Link href="/tasks" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700">Open task register</Link></div>
    <section className="mt-6 grid gap-3 sm:grid-cols-3"><article className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Open assignments</p><p className="mt-1 text-2xl font-semibold">{openCount}</p></article><article className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Overdue</p><p className="mt-1 text-2xl font-semibold">{overdueCount}</p></article><article className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Waiting for your review</p><p className="mt-1 text-2xl font-semibold">{reviewQueue.length}</p></article></section>
    {error && <p role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Your task list could not be loaded. Check the task migrations and membership access.</p>}
    <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Assigned to me</h2>{owned.length === 0 ? <div className="grid justify-items-center py-14 text-center"><ClipboardList size={30} className="text-slate-300"/><p className="mt-3 text-sm font-medium">No tasks assigned to you</p><p className="mt-1 text-xs text-slate-500">New assignments from your committees will appear here.</p></div> : <div className="mt-3 divide-y divide-slate-100">{owned.map((task) => <article key={task.id} className="flex flex-wrap items-start justify-between gap-3 py-4"><div className="flex min-w-0 gap-3"><span className="mt-0.5 text-slate-400">{task.status === "completed" || task.status === "approved" ? <CheckCircle2 size={18}/> : <CircleDashed size={18}/>}</span><div><p className="font-medium">{task.title}</p><p className="mt-1 text-xs text-slate-500">{unitNames.get(task.organizational_unit_id) ?? "Committee"} · {task.priority} priority{task.due_on ? ` · Due ${task.due_on}` : ""}</p>{task.description && <p className="mt-1 max-w-2xl text-sm text-slate-600">{task.description}</p>}</div></div><div className="flex flex-wrap items-center gap-3"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs capitalize text-slate-600">{task.status.replaceAll("_", " ")}</span>{["assigned", "changes_requested", "blocked", "on_hold", "reopened"].includes(task.status) && <form action={startTask}><input type="hidden" name="taskId" value={task.id}/><button className="text-xs font-semibold text-teal-800">Start</button></form>}{(task.status === "approved" || !task.requires_review && ["assigned", "in_progress"].includes(task.status)) && <form action={completeTask}><input type="hidden" name="taskId" value={task.id}/><button className="text-xs font-semibold text-teal-800">Complete</button></form>}{task.requires_review && task.status === "in_progress" && <form action={submitTaskForReview}><input type="hidden" name="taskId" value={task.id}/><button className="text-xs font-semibold text-teal-800">Submit for review</button></form>}</div></article>)}</div>}</section>
    <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2"><Clock3 size={17} className="text-teal-800"/><h2 className="font-semibold">Review queue</h2></div>{reviewQueue.length === 0 ? <p className="mt-3 text-sm text-slate-500">Nothing is waiting for your review.</p> : <div className="mt-2 divide-y divide-slate-100">{reviewQueue.map((task) => <article key={task.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="text-sm font-medium">{task.title}</p><p className="mt-1 text-xs text-slate-500">{unitNames.get(task.organizational_unit_id) ?? "Committee"} · {task.due_on ? `Due ${task.due_on}` : "No deadline"}</p></div><div className="flex gap-3"><form action={reviewTask}><input type="hidden" name="taskId" value={task.id}/><input type="hidden" name="decision" value="approved"/><button className="text-xs font-semibold text-teal-800">Approve</button></form><form action={reviewTask}><input type="hidden" name="taskId" value={task.id}/><input type="hidden" name="decision" value="changes_requested"/><button className="text-xs font-semibold text-orange-700">Request changes</button></form></div></article>)}</div>}</section>
  </div></main>;
}
