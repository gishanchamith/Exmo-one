import Link from "next/link";
import { ListPagination } from "@/components/list-pagination";
import { InlineWorkForm } from "@/components/inline-work-form";
import { committeeWork } from "@/lib/committee-work";
import { dateLabel, workspaceDate } from "@/lib/workspace-date";
import { completeTask, reviewTask, startTask, submitTaskForReview } from "@/app/tasks/actions";

export const instant = false;
const pageSize = 20;
const views = ["open", "overdue", "reviews", "closed"] as const;
const closed = "(completed,cancelled)";
const startable = ["assigned", "changes_requested", "blocked", "on_hold", "reopened"];
const button = "rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-medium text-teal-900 hover:bg-teal-100 disabled:opacity-50";

export default async function MyTasksPage({ searchParams }: PageProps<"/my-tasks">) {
  const { view: selected, task, page: pageParam } = await searchParams;
  const view = views.find(v => v === selected) ?? "open";
  const focused = typeof task === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(task) ? task : null;
  const page = focused ? 1 : Math.max(1, Math.min(10000, Number.parseInt(String(pageParam ?? "1"), 10) || 1));
  const { supabase, user, eventId, units, error: scopeError } = await committeeWork();
  const today = workspaceDate();
  const ownedCount = () => supabase.from("tasks").select("id", { count: "exact", head: true }).eq("event_edition_id", eventId).eq("owner_id", user.id);
  let query = supabase.from("tasks").select("id,title,description,status,priority,due_on,owner_id,reviewer_id,requires_review,organizational_unit_id")
    .eq("event_edition_id", eventId);
  if (focused) query = query.eq("id", focused).or(`owner_id.eq.${user.id},reviewer_id.eq.${user.id}`);
  else if (view === "reviews") query = query.eq("reviewer_id", user.id).eq("status", "submitted_for_review");
  else {
    query = query.eq("owner_id", user.id);
    query = view === "closed" ? query.in("status", ["completed", "cancelled"]) : query.not("status", "in", closed);
    if (view === "overdue") query = query.lt("due_on", today);
  }
  const offset = (page - 1) * pageSize;
  const [result, open, overdue, reviews, history] = await Promise.all([
    query.order("due_on", { ascending: true, nullsFirst: false }).order("id").range(offset, offset + pageSize),
    ownedCount().not("status", "in", closed),
    ownedCount().not("status", "in", closed).lt("due_on", today),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("event_edition_id", eventId).eq("reviewer_id", user.id).eq("status", "submitted_for_review"),
    ownedCount().in("status", ["completed", "cancelled"]),
  ]);
  const names = new Map(units.map(unit => [unit.id, unit.name]));
  const tabs = [
    { id: "open", label: "My assignments", count: open.count },
    { id: "overdue", label: "Overdue", count: overdue.count },
    { id: "reviews", label: "Needs my review", count: reviews.count },
    { id: "closed", label: "Completed & closed", count: history.count },
  ];
  const emptyText = focused ? "This task is outside your current assignments and reviews." : {
    open: "You have no open assignments.", overdue: "You have no overdue assignments.",
    reviews: "No tasks are waiting for your review.", closed: "You have no completed or cancelled assignments.",
  }[view];

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-5xl">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-2xl font-semibold">My Tasks</h1><p className="mt-1 text-sm text-slate-500">Your assignments, deadlines, and work waiting for your review.</p></div>
      <Link href="/tasks" className="rounded-lg border bg-white px-3 py-2 text-sm">Committee task register</Link>
    </header>
    <nav aria-label="Task views" className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">{tabs.map(tab => <Link key={tab.id}
      href={`/my-tasks?view=${tab.id}`} aria-current={!focused && view === tab.id ? "page" : undefined}
      className={`rounded-xl border px-4 py-3 text-sm ${!focused && view === tab.id ? "border-teal-300 bg-teal-50 text-teal-950" : "border-slate-200 bg-white"}`}>
      <span className="block text-lg font-semibold">{tab.count ?? "—"}</span>{tab.label}
    </Link>)}</nav>
    {(result.error || scopeError) && <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Your tasks could not be fully loaded. Refresh to try again.</p>}
    <section className="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-5">
      {!result.error && !result.data?.length && <p className="py-12 text-center text-sm text-slate-500">{emptyText}</p>}
      {(result.data ?? []).slice(0, pageSize).map(item => {
        const own = item.owner_id === user.id;
        const needsReview = item.reviewer_id === user.id && item.status === "submitted_for_review";
        const overdue = item.due_on && item.due_on < today && !["completed", "cancelled"].includes(item.status);
        return <article key={item.id} className="py-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs font-medium text-teal-800">{names.get(item.organizational_unit_id) ?? "Committee"}</p><h2 className="mt-1 font-semibold">{item.title}</h2></div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs capitalize">{item.status === "approved" ? "Approved · ready to close" : item.status.replaceAll("_", " ")}</span>
          </div>
          <p className="mt-2 flex flex-wrap gap-3 text-xs text-slate-600">
            <span className={overdue ? "font-semibold text-rose-700" : ""}>{item.due_on ? `${overdue ? "Overdue since" : "Due"} ${dateLabel(item.due_on)}` : "No deadline"}</span>
            <span className="capitalize">{item.priority} priority</span>{!own && <span>Assigned reviewer</span>}
          </p>
          {item.description && <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{item.description}</p>}
          <div className="mt-3 flex flex-wrap items-start gap-3">
            {own && startable.includes(item.status) && <InlineWorkForm action={startTask}><input type="hidden" name="taskId" value={item.id}/><button className={button}>{item.status === "assigned" ? "Start work" : "Resume work"}</button></InlineWorkForm>}
            {own && (item.status === "approved" || !item.requires_review && ["assigned", "in_progress"].includes(item.status)) && <InlineWorkForm action={completeTask}><input type="hidden" name="taskId" value={item.id}/><button className={button}>Mark complete</button></InlineWorkForm>}
            {own && item.requires_review && item.status === "in_progress" && <InlineWorkForm action={submitTaskForReview}><input type="hidden" name="taskId" value={item.id}/><button className={button}>Submit for review</button></InlineWorkForm>}
            {needsReview && <InlineWorkForm action={reviewTask} className="flex flex-wrap gap-2"><input type="hidden" name="taskId" value={item.id}/><button name="decision" value="approved" className={button}>Approve</button><button name="decision" value="changes_requested" className="rounded-lg border border-amber-300 px-3 py-2 text-sm text-amber-900">Request changes</button></InlineWorkForm>}
          </div>
        </article>;
      })}
    </section>
    <ListPagination page={page} hasMore={(result.data?.length ?? 0) > pageSize} href={p => `/my-tasks?view=${view}&page=${p}`} />
  </div></main>;
}
