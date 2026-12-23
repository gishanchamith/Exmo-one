import Link from "next/link";
import { ArrowRight, Flag, Users } from "lucide-react";
import { committeeWork } from "@/lib/committee-work";
import { completionRate, type CommitteeDelivery } from "@/lib/committee-delivery";
import { dateLabel } from "@/lib/workspace-date";

export const instant = false;

export default async function DepartmentsPage({ searchParams }: PageProps<"/departments">) {
  const { view: selection, sort: order } = await searchParams;
  const view = selection === "mine" || selection === "attention" ? selection : "all";
  const sort = order === "completion" || order === "overdue" ? order : "name";
  const { supabase, edition, eventId, units, activeMemberships, can, error } = await committeeWork();
  const result = await supabase.rpc("get_committee_delivery_summary", { target_event: eventId });
  const teams: CommitteeDelivery[] = result.data ?? [];
  const needsAttention = (team: CommitteeDelivery) => team.overdue_task_count > 0 || team.overdue_milestone_count > 0 || team.blocked_task_count > 0;
  const displayed = teams.filter(team => view === "all" || (view === "mine" ? team.my_committee : needsAttention(team)));
  displayed.sort((a, b) => {
    const primary = sort === "completion" ? (completionRate(b) ?? -1) - (completionRate(a) ?? -1)
      : sort === "overdue" ? b.overdue_task_count + b.overdue_milestone_count - a.overdue_task_count - a.overdue_milestone_count : 0;
    return primary || a.committee_name.localeCompare(b.committee_name);
  });
  const membershipUnitIds = new Set(activeMemberships.map(member => member.organizational_unit_id));
  const branchUnits = new Map<string, typeof units>();
  for (const unit of units) {
    if (unit.parent_id) {
      const siblings = branchUnits.get(unit.parent_id) ?? [];
      siblings.push(unit);
      branchUnits.set(unit.parent_id, siblings);
    }
  }
  function detailsFor(root: string) {
    const visited = new Set<string>();
    const queue = units.filter(unit => unit.id === root);
    const visible: typeof units = [];
    for (const unit of queue) {
      if (visited.has(unit.id)) continue;
      visited.add(unit.id);
      if (membershipUnitIds.has(unit.id) || can(unit.id, "tasks.manage") || can(unit.id, "tasks.read")) visible.push(unit);
      queue.push(...(branchUnits.get(unit.id) ?? []));
    }
    return visible;
  }
  const views = [{ value: "all", label: "All visible", count: teams.length },
    { value: "mine", label: "My committees", count: teams.filter(team => team.my_committee).length },
    { value: "attention", label: "Needs attention", count: teams.filter(needsAttention).length }];

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><Link href="/projects" className="text-sm font-medium text-teal-800">{edition ? `${edition.name} ${edition.year}` : "EXMO"} overview</Link>
        <h1 className="mt-2 text-2xl font-semibold">Committee Progress</h1>
        <p className="mt-1 text-sm text-slate-600">Compare delivery across committees, including their subcommittees.</p></div>
      <Link href="/reports" className="rounded-lg border bg-white px-3 py-2 text-sm">Weekly Reports</Link>
    </header>
    {(result.error || error) && <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Committee progress could not be fully loaded. Refresh to try again.</p>}
    <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
      <nav aria-label="Committee views" className="flex flex-wrap gap-2">{views.map(item => <Link key={item.value}
        href={`/departments?view=${item.value}&sort=${sort}`} aria-current={item.value === view ? "page" : undefined}
        className={`rounded-lg border px-3 py-2 text-sm ${item.value === view ? "border-teal-200 bg-teal-50 font-semibold text-teal-950" : "border-slate-200 bg-white"}`}>{item.label} ({item.count})</Link>)}</nav>
      <form method="get" className="flex items-center gap-2 text-sm"><input type="hidden" name="view" value={view}/><label htmlFor="committee-sort" className="text-slate-600">Sort by</label><select id="committee-sort" name="sort" defaultValue={sort} className="rounded-lg border bg-white p-2"><option value="name">Committee</option><option value="completion">Task completion</option><option value="overdue">Overdue work</option></select><button className="rounded-lg border bg-white px-3 py-2">Apply</button></form>
    </div>
    <div className="mt-4 grid gap-4 lg:grid-cols-2">{displayed.map(team => {
      const rate = completionRate(team);
      const detailUnits = detailsFor(team.committee_unit_id);
      return <article key={team.committee_unit_id} className="rounded-xl border border-slate-200 bg-white p-5">
        <header className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="text-lg font-semibold">{team.committee_name}</h2>
          {team.my_committee && <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-900">My committee</span>}
        </header>
        <div className="mt-4 flex justify-between gap-3 text-sm"><span>{team.completed_task_count} of {team.task_count} tasks complete</span><span className="font-semibold">{rate === null ? "No tasks" : `${rate}%`}</span></div>
        {rate !== null && <progress className="mt-2 h-2 w-full accent-teal-700" value={rate} max={100} aria-label={`${team.committee_name} task completion`}/>}
        <dl className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-3">
          <Metric label="Overdue tasks" value={team.overdue_task_count} attention/>
          <Metric label="Blocked tasks" value={team.blocked_task_count} attention/>
          <Metric label="Open requests" value={team.open_request_count}/>
          <Metric label="Milestones complete" value={`${team.completed_milestone_count}/${team.milestone_count}`}/>
          <Metric label="Overdue milestones" value={team.overdue_milestone_count} attention/>
          <Metric label="Latest weekly report" value={team.latest_report_on ? dateLabel(team.latest_report_on) : "Awaiting report"}/>
        </dl>
        <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-600"><span className="inline-flex items-center gap-1"><Users size={14}/>{team.active_member_count} active members</span><span>{team.active_volunteer_count} active volunteers</span>{team.latest_report_status && <span className="capitalize">Report {team.latest_report_status}</span>}</div>
        {detailUnits.length > 0 && <details className="mt-4 border-t border-slate-100 pt-3">
          <summary className="cursor-pointer text-sm font-medium text-teal-900">Open committee work</summary>
          <ul className="mt-2 divide-y divide-slate-100">{detailUnits.map(unit => <li key={unit.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"><span>{unit.name}</span><span className="flex gap-3"><Link className="inline-flex items-center gap-1 text-teal-800" href={`/tasks?unit=${unit.id}`}>Tasks <ArrowRight size={12}/></Link><Link className="inline-flex items-center gap-1 text-teal-800" href={`/milestones?unit=${unit.id}`}><Flag size={12}/> Milestones</Link></span></li>)}</ul>
        </details>}
      </article>;
    })}</div>
    {!result.error && !displayed.length && <p className="mt-4 rounded-xl border bg-white p-8 text-center text-sm text-slate-600">{view === "attention" && teams.length ? "No visible committees have blocked or overdue work." : view === "mine" && teams.length ? "You are viewing committee progress as event leadership." : "No committee scorecards are available for this view."}</p>}
    <p className="mt-4 text-xs text-slate-500">Task completion counts finished work. An approved task counts as complete once its assignee closes it.</p>
  </div></main>;
}

function Metric({ label, value, attention }: { label: string; value: string | number; attention?: boolean }) {
  return <div><dt className="text-xs text-slate-600">{label}</dt><dd className={`mt-1 text-sm font-semibold ${attention && Number(value) > 0 ? "text-rose-800" : "text-slate-900"}`}>{value}</dd></div>;
}
